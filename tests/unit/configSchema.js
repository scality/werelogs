const assert = require('assert');

const werelogs = require('../../index');

const { configSchema } = werelogs;

describe('configSchema', () => {
    it('should give the werelogs defaults to a missing configuration', () => {
        assert.deepStrictEqual(configSchema.validate(undefined).value, {
            level: 'info',
            dump: 'error',
        });
    });

    it('should give the werelogs defaults to missing options', () => {
        assert.deepStrictEqual(configSchema.validate({ level: 'debug' }).value, {
            level: 'debug',
            dump: 'error',
        });
    });

    [
        { level: 'invalid' },
        { dump: 3 },
        { level: 'warn', dump: 'info' },
        { dump: 'debug' },
        { streams: [{ stream: process.stdout }] },
        { unknownOption: 42 },
    ].forEach(config => {
        it(`should reject ${JSON.stringify(config)}`, () => {
            const { error } = configSchema.validate(config);
            assert(error, 'Expected a validation error.');
        });
    });

    it('should name both levels when the dump level is below the log level', () => {
        const { error } = configSchema.validate({ level: 'warn', dump: 'info' });
        assert.strictEqual(error.message, '"dump" level info must not be below "level" warn');
    });

    it('should give a configuration that werelogs accepts', () => {
        const api = new werelogs.Werelogs();
        api.reconfigure(configSchema.validate({ level: 'debug', dump: 'warn' }).value);
        assert.strictEqual(api.config.level, 'debug');
        assert.strictEqual(api.config.dump, 'warn');
    });
});
