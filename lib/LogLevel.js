/** Names of the logging levels, from the least to the most severe. */
const logLevels = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];

/**
 * This function tells whether an entry of the given level should be output,
 * when the logging level configured is 'floorLevel'. Both levels are expected
 * to be valid: the configuration schema rejects any other.
 *
 * @function shouldLog
 *
 * @param {string} level        The level of the log entry for which to check
 *                              if it should log
 * @param {string} floorLevel   The configured logging level, acting as a floor
 *                              under which entries are not logged.
 *
 * @return {boolean}    true if the entry of log level 'level' should be output
 *                      false if the entry of log level 'level' should not be
 *                      output
 */
function shouldLog(level, floorLevel) {
    return logLevels.indexOf(level) >= logLevels.indexOf(floorLevel);
}

module.exports = {
    logLevels,
    shouldLog,
};
