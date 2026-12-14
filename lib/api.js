const Config = require('./Config');
const Logger = require('./Logger');

class API {
    /**
     * This is the constructor of the Logger class. It takes optional
     * configuration parameters, that allow to modify its behavior.
     *
     * @param {object} config         - A configuration object for werelogs.
     * @param {string} config.level   - The name of the logging level ('trace',
     *                                  'debug', 'info', 'warn', 'error' and
     *                                  'fatal' in order of importance.)
     * @param {string} config.dump    - The name of the log dumping level
     *                                  ('trace', 'debug', 'info', 'warn',
     *                                  'error' and 'fatal' in order of
     *                                  importance.)
     * @param {object[]} config.streams - The streams into which to log. This
     *                                    is an Array of objects which have a
     *                                    field named 'stream', which is
     *                                    writeable.
     * @param {number} config.maxBufferedBytes - When an output stream
     *                                    buffers at least this many bytes,
     *                                    log lines to that stream are dropped
     *                                    until it is fully flushed (default
     *                                    64MiB, at most 512MiB).
     */
    constructor(config) {
        this.config = new Config(config);
        this.preboundLogger = Logger.bind(null, this.config);
    }

    /**
     * This is a thunk function that allows reconfiguring the streams and log
     * levels of all Logger and future RequestLogger objects. Note that
     * existing RequestLogger will live their lifespan retaining the old
     * configuration.
     * If the provided configuration is erroneous, the function throws and
     * the configuration is left unchanged.
     *
     * @throws {joi.ValidationError} - The resulting configuration is invalid:
     *                                an option has a wrong type or value, or
     *                                the dump level is below the log level
     *
     * @param {object} config         - A configuration object for werelogs.
     * @param {string} config.level   - The name of the logging level ('trace',
     *                                  'debug', 'info', 'warn', 'error' and
     *                                  'fatal' in order of importance.)
     * @param {string} config.dump    - The name of the log dumping level
     *                                  ('trace', 'debug', 'info', 'warn',
     *                                  'error' and 'fatal' in order of
     *                                  importance.)
     * @param {object[]} config.streams - The streams into which to log. This
     *                                    is an Array of objects which have a
     *                                    field named 'stream', which is
     *                                    writeable.
     * @param {number} config.maxBufferedBytes - When an output stream
     *                                    buffers at least this many bytes,
     *                                    log lines to that stream are dropped
     *                                    until it is fully flushed (default
     *                                    64MiB, at most 512MiB).
     *
     * @returns {undefined}
     *
     */
    reconfigure(config) {
        this.config.update(config);
    }

    get Logger() {
        return this.preboundLogger;
    }
}

module.exports = API;
