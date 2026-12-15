const os = require('os');
const safeJSONStringify = require('safe-json-stringify');
const fastJSONStringify = require('fast-safe-stringify');
const LogLevel = require('./LogLevel');

/*
 * JSON.stringify (and fast-safe-stringify) only serialize enumerable own
 * properties, so Error instances (whose `message` and `name` are
 * non-enumerable) serialize to `{}`, or to a partial object when subclasses
 * add own props like `code`/`$metadata`). This replacer flattens any Error
 * value to a plain object that preserves `message` and `name` alongside any
 * own enumerable props.
 */
function errorReplacer(_key, value) {
    if (value instanceof Error) {
        return {
            ...value,
            message: value.message,
            name: value.name,
        };
    }
    return value;
}

/*
 * This function safely stringifies JSON. If an exception occcurs (due to
 * circular references, exceptions thrown from object getters etc.), the module
 * safe-json-stringify is used to remove the offending property and return a
 * stringified object. This approach is ideal as it does not tax every log entry
 * to use the module and has been tested using Cosbench to verify that it doesn't
 * introduce any regression in performance.
 */
function safeStringify(obj) {
    let str;
    try {
        // Try to stringify the object (fast version)
        str = fastJSONStringify(obj, errorReplacer);
    } catch {
        // fallback to remove circular object references or other exceptions
        // eslint-disable-next-line no-param-reassign
        obj.unsafeJSON = true;
        return safeJSONStringify(obj, errorReplacer);
    }
    return str;
}

function isWriteableStream(s) {
    if (!s.stream) {
        return false;
    }
    // duck typing to check if the obect is a writeable stream
    return s.stream.writable;
}

/*
 * Default maximum number of bytes that may be buffered in an output stream
 * before log lines get dropped.
 *
 * Writes to a stream that cannot keep up (e.g. a pipe to a slow reader) are
 * buffered in memory.
 */
const DEFAULT_MAX_BUFFERED_BYTES = 64 * 1024 * 1024;

/*
 * Highest value accepted for the maxBufferedBytes option.
 *
 * Node.js flushes the buffered writes of a socket or pipe in a single batch
 * once the stream is writable again. It reserves 3 bytes per character of
 * each string chunk and fails the batch with ENOBUFS above INT_MAX bytes, so
 * at about 716M characters. A stream counts its buffered string chunks in
 * characters, and a stream may buffer one line past maxBufferedBytes.
 */
const MAX_BUFFERED_BYTES_LIMIT = 512 * 1024 * 1024;

// number of lines dropped by all SimpleLogger instances since the process
// started, kept here to survive the SimpleLogger rebuilds on reconfiguration
let totalDroppedLines = 0;

class SimpleLogger {
    /**
     * @param {string} name - The logger name
     * @param {object[]} [streams] - The output streams, as objects with a
     *     'level' and a writable 'stream' field
     * @param {object} [options] - Options
     * @param {number} [options.maxBufferedBytes] - When an output stream
     *     buffers at least this many bytes, log lines to that stream are
     *     dropped until it is fully flushed. Then a single warning line
     *     reports how many lines were dropped.
     */
    constructor(name, streams, options) {
        this.name = name;
        this.streams = [{ level: 'trace', stream: process.stdout }];
        if (streams) {
            if (!Array.isArray(streams)) {
                throw new Error('Invalid streams. streams must be an array list of writeable streams');
            }
            this.streams = streams.filter(isWriteableStream);
        }
        this.hostname = os.hostname();
        this.maxBufferedBytes = (options && options.maxBufferedBytes) || DEFAULT_MAX_BUFFERED_BYTES;
        // number of lines dropped by stream entry, for streams whose lines
        // are being dropped
        this.droppedLines = new Map();
    }

    log(level, fields, message) {
        let logFields;
        let logMsg;
        if (message === undefined && typeof fields === 'string') {
            logMsg = fields;
            logFields = {};
        } else {
            logMsg = message;
            logFields = fields || {};
        }

        this.streams.forEach(s => {
            if (LogLevel.shouldLog(level, s.level) && !this._mustDropLine(s)) {
                this._writeLine(s, { ...logFields, level, message: logMsg });
            }
        });
    }

    info(fields, message) {
        this.log('info', fields, message);
    }

    debug(fields, message) {
        this.log('debug', fields, message);
    }

    trace(fields, message) {
        this.log('trace', fields, message);
    }

    warn(fields, message) {
        this.log('warn', fields, message);
    }

    error(fields, message) {
        this.log('error', fields, message);
    }

    fatal(fields, message) {
        this.log('fatal', fields, message);
    }

    // fields must be an object owned by the caller: it gets modified
    _writeLine(s, fields) {
        /* eslint-disable no-param-reassign */
        fields.hostname = this.hostname;
        fields.pid = process.pid;
        /* eslint-enable no-param-reassign */
        s.stream.write(`${safeStringify(fields)}\n`);
    }

    /*
     * Returns true if the line must be dropped instead of written to the
     * stream, because the stream buffers too much data or has not flushed it
     * all since the first line dropped.
     */
    _mustDropLine(s) {
        if (this.droppedLines.has(s)) {
            this.droppedLines.set(s, this.droppedLines.get(s) + 1);
            totalDroppedLines += 1;
            return true;
        }
        const { stream } = s;
        // Only drop when the stream is waiting to emit 'drain', i.e. when
        // a write returned false: then 'drain' is guaranteed to be emitted
        // once the stream has flushed all of its buffer, whatever its
        // highWaterMark.
        if (!(stream.writableLength >= this.maxBufferedBytes && stream.writableNeedDrain)) {
            return false;
        }
        this.droppedLines.set(s, 1);
        totalDroppedLines += 1;
        stream.once('drain', () => this._resumeLogging(s));
        return true;
    }

    /*
     * Ends the drop period of a stream: logs how many lines were dropped.
     */
    _resumeLogging(s) {
        const droppedLines = this.droppedLines.get(s);
        this.droppedLines.delete(s);
        this._writeLine(s, {
            name: this.name,
            time: Date.now(),
            level: 'warn',
            message: 'log lines dropped: output stream buffer was full',
            droppedLines,
            maxBufferedBytes: this.maxBufferedBytes,
        });
    }
}

module.exports = SimpleLogger;
module.exports.DEFAULT_MAX_BUFFERED_BYTES = DEFAULT_MAX_BUFFERED_BYTES;
module.exports.MAX_BUFFERED_BYTES_LIMIT = MAX_BUFFERED_BYTES_LIMIT;
module.exports.getDroppedLines = () => totalDroppedLines;
