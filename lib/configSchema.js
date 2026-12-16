const joi = require('joi');

const { logLevels, shouldLog } = require('./LogLevel');

/**
 * Schema of the werelogs options that can be set from a JSON configuration,
 * that is all of them but the output streams. Missing options get the
 * werelogs defaults, and a dump level below the log level is rejected.
 *
 * A service can validate the logging section of its own configuration with
 * it, then pass the result to configure().
 */
const configSchema = joi
    .object({
        /** Least severe level of the log entries werelogs outputs. */
        level: joi
            .string()
            .valid(...logLevels)
            .default('info'),

        /** Level from which an entry of a request logger outputs all the
            entries that request logger buffered, whatever their level. At
            least the log level. */
        dump: joi
            .string()
            .valid(...logLevels)
            .default('error'),
    })
    .custom((config, helpers) => {
        if (!shouldLog(config.dump, config.level)) {
            return helpers.error('werelogs.dumpBelowLevel', { dump: config.dump, level: config.level });
        }
        return config;
    })
    .messages({
        'werelogs.dumpBelowLevel': '"dump" level {#dump} must not be below "level" {#level}',
    })
    .default();

module.exports = configSchema;
