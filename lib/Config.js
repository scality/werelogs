const joi = require('joi');

const configSchema = require('./configSchema');
const SimpleLogger = require('./SimpleLogger');

/*
 * Schema of the whole configuration, once updated: the JSON configuration
 * schema plus the output streams. Values are not converted, and unknown
 * options are rejected.
 */
const updateSchema = configSchema
    .keys({
        streams: joi.array().min(1).items(joi.object()),
    })
    .prefs({ convert: false });

/**
 * This class is the central point of the once-only configuration system for
 * werelogs. It is instanciated once to be exported, and all configuration
 * operations go through this object. This is the way we chose for the
 * configuration to be shared at a library-level, in order to set the
 * configuration only once as a user of werelogs.
 */
class Config {
    /**
     * This is the default constructor of the Config Object, and the only way
     * to instanciate it (with default parameters).
     *
     * @param {object} conf             - A configuration object for werelogs.
     * @param {string} conf.level       - The string name of the logging level
     *                                    ('trace', 'debug', 'info', 'warn',
     *                                    'error' and 'fatal' in order of
     *                                    importance.)
     * @param {string} conf.dump        - The string name of the log dumping
     *                                    level ('trace', 'debug', 'info',
     *                                    'warn', 'error' and 'fatal' in order
     *                                    of importance.)
     * @param {object[]} conf.streams   - The array of streams into which to
     *                                    log. This is an Array of objects
     *                                    which have a field named 'stream',
     *                                    which is writeable.
     * @param {number} conf.maxBufferedBytes - When an output stream buffers
     *                                    at least this many bytes, log lines
     *                                    to that stream are dropped until it
     *                                    is fully flushed (default 64MiB, at
     *                                    most 512MiB).
     *
     * @returns {undefined}
     */
    constructor(conf) {
        this.logLevel = 'info';
        this.dumpThreshold = 'error';
        this.streams = [{ level: 'trace', stream: process.stdout }];
        this.maxBufferedBytes = SimpleLogger.DEFAULT_MAX_BUFFERED_BYTES;
        this.simpleLogger = this._newSimpleLogger();
        if (conf) {
            this.update(conf);
        }
    }

    /**
     * This method resets the state of the Config Object, by setting only
     * default values inside.
     *
     * @returns {Config} - this
     */
    reset() {
        return this.update({
            level: 'info',
            dump: 'error',
            streams: [{ level: 'trace', stream: process.stdout }],
            maxBufferedBytes: SimpleLogger.DEFAULT_MAX_BUFFERED_BYTES,
        });
    }

    _newSimpleLogger() {
        return new SimpleLogger('werelogs', this.streams, {
            maxBufferedBytes: this.maxBufferedBytes,
        });
    }

    /**
     * This is the central nervous system of this Configuration object.
     * It supports updating the current configuration, and will re-generate
     * the internal SimpleLogger if the streams array changed. Options left
     * out or set to undefined keep their current value. The resulting configuration is
     * validated before any option changes: on error, nothing is changed.
     *
     * @param {object} config         - A configuration object for werelogs.
     * @param {string} config.level   - The string name of the logging level
     *                                  ('trace', 'debug', 'info', 'warn',
     *                                  'error' and 'fatal' in order of
     *                                  importance.)
     * @param {string} config.dump    - The string name of the log dumping level
     *                                  ('trace', 'debug', 'info', 'warn',
     *                                  'error' and 'fatal' in order of
     *                                  importance.)
     * @param {object[]} config.streams - The array of streams into which to
     *                                    log. This is an Array of objects
     *                                    which have a field named 'stream',
     *                                    which is writeable.
     * @param {number} config.maxBufferedBytes - When an output stream
     *                                    buffers at least this many bytes,
     *                                    log lines to that stream are dropped
     *                                    until it is fully flushed (at most
     *                                    512MiB).
     *
     * @throws {joi.ValidationError} - The resulting configuration is invalid:
     *                                an option has a wrong type or value, or
     *                                the dump level is below the log level
     *
     * @returns {Config} - this
     */
    update(config) {
        if (!config) {
            return this;
        }

        // an option set to undefined is ignored, as if it were left out
        const has = option => config[option] !== undefined;

        // Validate the configuration that results from the update, so that
        // "dump" is checked against "level" whichever of them changes.
        joi.attempt(
            {
                level: this.logLevel,
                dump: this.dumpThreshold,
                streams: this.streams,
                maxBufferedBytes: this.maxBufferedBytes,
                ...Object.fromEntries(Object.entries(config).filter(([, value]) => value !== undefined)),
            },
            updateSchema,
            'Invalid werelogs configuration:',
        );

        if (has('level')) {
            this.logLevel = config.level;
        }

        if (has('dump')) {
            this.dumpThreshold = config.dump;
        }

        if (has('streams')) {
            this.streams = config.streams.map(stream => {
                stream.level = 'trace'; // eslint-disable-line no-param-reassign
                return stream;
            });
        }

        if (has('maxBufferedBytes')) {
            this.maxBufferedBytes = config.maxBufferedBytes;
        }

        if (has('streams') || has('maxBufferedBytes')) {
            this.simpleLogger = this._newSimpleLogger();
        }

        return this;
    }

    /**
     * This function is a simple getter to get access to the config's internal
     * SimpleLogger. By using this function instead of keeping a reference to
     * a SimpleLogger instance, we make it so that we can switch loggers
     * on-the-fly for the loggers that rely on this.
     *
     * @returns {SimpleLogger} - A SimpleLogger to be used for logging
     *                           operations by the user code.
     */
    get logger() {
        return this.simpleLogger;
    }

    /**
     * This function is a simple getter to get access to the config's internal
     * logging level. By using this function instead of keeping a reference to
     * it, we make it so that we can switch configuration on-the-fly for the
     * loggers that rely on this.
     *
     * @returns {string} - The configured logging level
     */
    get level() {
        return this.logLevel;
    }

    /**
     * This function is a simple getter to get access to the config's internal
     * dump Threshold. By using this function instead of keeping a reference to
     * it, we make it so that we can switch configuration on-the-fly for the
     * loggers that rely on this.
     *
     * @returns {string} - The configured dump threshold
     */
    get dump() {
        return this.dumpThreshold;
    }
}

module.exports = Config;
