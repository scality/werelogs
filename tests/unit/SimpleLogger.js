const assert = require('assert');
const { PassThrough, Writable } = require('stream');

const SimpleLogger = require('../../lib/SimpleLogger');
const { getDroppedLines } = require('../../index');

function captureLog(fn) {
    const pass = new PassThrough();
    const records = [];
    pass.on('data', data => records.push(data.toString()));
    const logger = new SimpleLogger('test', [{ level: 'trace', stream: pass }]);
    fn(logger);
    return records.map(r => JSON.parse(r.trim()));
}

describe('SimpleLogger Error serialization', () => {
    it('serializes a plain Error with its message and name', () => {
        const [entry] = captureLog(log => {
            log.error({ error: new Error('boom') }, 'plain Error');
        });

        assert.strictEqual(entry.error.message, 'boom');
        assert.strictEqual(entry.error.name, 'Error');
    });

    it('preserves own enumerable props on Error subclasses', () => {
        class S3ServiceException extends Error {
            constructor(opts) {
                super(opts.message);
                this.name = opts.name;
            }
        }
        const err = new S3ServiceException({
            name: 'NoSuchBucket',
            message: 'The specified bucket does not exist',
        });
        err.$metadata = { httpStatusCode: 404 };

        const [entry] = captureLog(log => {
            log.error({ error: err }, 'sdk v3 style');
        });

        assert.strictEqual(entry.error.message, 'The specified bucket does not exist');
        assert.strictEqual(entry.error.name, 'NoSuchBucket');
        assert.deepStrictEqual(entry.error.$metadata, { httpStatusCode: 404 });
    });

    it('does not include the stack', () => {
        const [entry] = captureLog(log => {
            log.error({ error: new Error('boom') }, 'no stack');
        });

        assert.strictEqual(entry.error.stack, undefined);
    });

    it('leaves non-Error fields untouched', () => {
        const [entry] = captureLog(log => {
            log.info({ foo: 1, nested: { bar: 'baz' } }, 'plain object');
        });

        assert.strictEqual(entry.foo, 1);
        assert.deepStrictEqual(entry.nested, { bar: 'baz' });
    });

    it('serializes Errors nested inside other fields', () => {
        const [entry] = captureLog(log => {
            log.error(
                {
                    // eslint-disable-next-line camelcase
                    healthStatus: { aws_location: { error: new Error('down') } },
                },
                'nested',
            );
        });

        assert.strictEqual(entry.healthStatus.aws_location.error.message, 'down');
        assert.strictEqual(entry.healthStatus.aws_location.error.name, 'Error');
    });
});

/*
 * A writable stream that keeps its writes pending until flush() is called,
 * like a pipe whose reader does not keep up.
 */
class SlowStream extends Writable {
    constructor(highWaterMark) {
        super({ highWaterMark });
        this.records = [];
        this.pendingCallbacks = [];
    }

    _write(chunk, encoding, callback) {
        this.records.push(JSON.parse(chunk.toString()));
        this.pendingCallbacks.push(callback);
    }

    // complete the given number of pending writes, or all of them
    flush(count = Infinity) {
        for (let i = 0; i < count && this.pendingCallbacks.length > 0; i += 1) {
            // completing a write submits the next buffered one to _write()
            this.pendingCallbacks.shift()();
        }
    }
}

const levels = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];

function logLines(logger, level, count) {
    for (let i = 0; i < count; i += 1) {
        logger.log(level, { lineNumber: i }, 'some log line');
    }
}

describe('SimpleLogger with a slow output stream', () => {
    const maxBufferedBytes = 2000;
    let initialDroppedLines;

    beforeEach(() => {
        initialDroppedLines = getDroppedLines();
    });

    // the public count of dropped lines never gets reset: check its increase
    function droppedLinesSinceTestStart() {
        return getDroppedLines() - initialDroppedLines;
    }

    // checks the records of a stream that dropped lines once, and returns the
    // warning reporting them
    function checkDroppedBatch(stream, linesLogged) {
        const writtenLines = stream.records.filter(r => r.message === 'some log line');
        const warnings = stream.records.filter(r => r.droppedLines !== undefined);
        assert.strictEqual(warnings.length, 1);
        const [warning] = warnings;
        assert.strictEqual(warning.level, 'warn');
        assert.strictEqual(warning.maxBufferedBytes, maxBufferedBytes);
        assert(writtenLines.length > 0);
        assert(warning.droppedLines > 0);
        assert.strictEqual(writtenLines.length + warning.droppedLines, linesLogged);
        // the warning comes after the lines written before dropping
        assert.strictEqual(stream.records.indexOf(warning), writtenLines.length);
        return warning;
    }

    it('uses a 64MiB limit by default', () => {
        const logger = new SimpleLogger('test', [{ level: 'trace', stream: new PassThrough() }]);
        assert.strictEqual(logger.maxBufferedBytes, 64 * 1024 * 1024);
    });

    it('writes all lines while the stream buffers less than the limit', () => {
        const stream = new SlowStream(100);
        const logger = new SimpleLogger('test', [{ level: 'trace', stream }], { maxBufferedBytes: 100000 });
        logLines(logger, 'info', 50);
        stream.flush();
        assert.strictEqual(stream.records.length, 50);
        assert(stream.records.every(r => r.droppedLines === undefined));
        assert.strictEqual(droppedLinesSinceTestStart(), 0);
    });

    levels.forEach(level => {
        it(`drops ${level} lines over the limit and reports them on drain`, () => {
            const stream = new SlowStream(100);
            const logger = new SimpleLogger('test', [{ level: 'trace', stream }], { maxBufferedBytes });
            logLines(logger, level, 100);
            assert(stream.writableLength >= maxBufferedBytes);
            assert(stream.writableLength < maxBufferedBytes + 500);
            // lines are counted as they are dropped, before the stream flushes
            const droppedLinesBeforeFlush = droppedLinesSinceTestStart();
            stream.flush();
            const warning = checkDroppedBatch(stream, 100);
            assert.strictEqual(droppedLinesBeforeFlush, warning.droppedLines);
            assert.strictEqual(droppedLinesSinceTestStart(), warning.droppedLines);
        });
    });

    it('keeps dropping lines until the stream is fully flushed', () => {
        const stream = new SlowStream(100);
        const logger = new SimpleLogger('test', [{ level: 'trace', stream }], { maxBufferedBytes });
        logLines(logger, 'info', 100);
        // get below the limit without emptying the buffer
        stream.flush(stream.pendingCallbacks.length + 15);
        assert(stream.writableLength > 0);
        assert(stream.writableLength < maxBufferedBytes);
        logLines(logger, 'info', 10);
        stream.flush();
        const warning = checkDroppedBatch(stream, 110);
        assert.strictEqual(droppedLinesSinceTestStart(), warning.droppedLines);
    });

    it('resumes logging after each drain', () => {
        const stream = new SlowStream(100);
        const logger = new SimpleLogger('test', [{ level: 'trace', stream }], { maxBufferedBytes });
        logLines(logger, 'info', 100);
        stream.flush();
        const firstWarning = checkDroppedBatch(stream, 100);
        const firstBatchSize = stream.records.length;
        stream.records = [];
        logLines(logger, 'info', 100);
        stream.flush();
        const secondWarning = checkDroppedBatch(stream, 100);
        assert.strictEqual(stream.records.length, firstBatchSize);
        // the count of dropped lines adds up over the drop periods
        assert.strictEqual(droppedLinesSinceTestStart(), firstWarning.droppedLines + secondWarning.droppedLines);
    });

    it('drops no line while the stream buffers less than its highWaterMark', () => {
        // the stream will not emit 'drain' as no write returns false
        const stream = new SlowStream(100000);
        const logger = new SimpleLogger('test', [{ level: 'trace', stream }], { maxBufferedBytes });
        logLines(logger, 'info', 100);
        assert(stream.writableLength >= maxBufferedBytes);
        assert(!stream.writableNeedDrain);
        stream.flush();
        assert.strictEqual(stream.records.length, 100);
        assert(stream.records.every(r => r.droppedLines === undefined));
        assert.strictEqual(droppedLinesSinceTestStart(), 0);
    });

    it('drops lines only to the streams over the limit', () => {
        const slowStream = new SlowStream(100);
        const fastStream = new PassThrough();
        const fastRecords = [];
        fastStream.on('data', data => fastRecords.push(JSON.parse(data.toString())));
        const logger = new SimpleLogger(
            'test',
            [
                { level: 'trace', stream: slowStream },
                { level: 'trace', stream: fastStream },
            ],
            { maxBufferedBytes },
        );
        logLines(logger, 'info', 100);
        slowStream.flush();
        const warning = checkDroppedBatch(slowStream, 100);
        assert.strictEqual(fastRecords.length, 100);
        assert.strictEqual(droppedLinesSinceTestStart(), warning.droppedLines);
    });

    it('never drops lines to a stream that does not tell its buffered size', () => {
        const records = [];
        const stream = {
            writable: true,
            write: chunk => records.push(chunk),
        };
        const logger = new SimpleLogger('test', [{ level: 'trace', stream }], { maxBufferedBytes: 1 });
        logLines(logger, 'info', 100);
        assert.strictEqual(records.length, 100);
        assert.strictEqual(droppedLinesSinceTestStart(), 0);
    });
});
