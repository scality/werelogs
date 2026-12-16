const assert = require('assert');

const LogLevel = require('../../lib/LogLevel');

const levels = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];

describe('LogLevel', () => {
    describe('shouldLog(level, floor)', () => {
        levels.forEach(level =>
            it(`should return true on "${level}" parameters`, done => {
                assert.strictEqual(
                    LogLevel.shouldLog(level, level),
                    true,
                    `Expected ${level} floor to allow logging ${level} level.`,
                );
                done();
            }),
        );
    });
});
