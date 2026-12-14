const assert = require('assert');
const { PassThrough } = require('stream');

const Config = require('../../lib/Config');

describe('Config', () => {
    const config = new Config();

    beforeEach(() => {
        config.reset();
    });

    it('should work with default configuration', done => {
        assert.doesNotThrow(() => {
            config.logger.info('test message');
        }, Error);
        done();
    });

    [
        { option: 'level', value: 'debug' },
        { option: 'dump', value: 'warn' },
        { option: 'maxBufferedBytes', value: 1000 },
    ].forEach(({ option, value }) => {
        it(`${option} should be updateable`, () => {
            assert.notStrictEqual(config[option], value, `Expected original config.${option} to differ from ${value}.`);
            config.update({ [option]: value });
            assert.strictEqual(config[option], value, `Expected config.${option} to be updated.`);
        });

        it(`${option} should be reset`, () => {
            const defaultValue = config[option];
            config.update({ [option]: value });
            config.reset();
            assert.strictEqual(config[option], defaultValue, `Expected config.${option} to be reset.`);
        });
    });

    it('should not be modified by an empty config object', () => {
        const origConfig = { ...config };
        const origLogger = config.logger;
        config.update({});
        assert.deepStrictEqual({ ...config }, origConfig);
        // a rebuilt logger would be deeply equal to the original one
        assert.strictEqual(config.logger, origLogger, 'Expected logger not to have been rebuilt.');
    });

    it('maxBufferedBytes should default to 64MiB', () => {
        assert.strictEqual(config.maxBufferedBytes, 64 * 1024 * 1024);
        assert.strictEqual(config.logger.maxBufferedBytes, 64 * 1024 * 1024);
    });

    it('maxBufferedBytes should be passed to the logger', () => {
        config.update({ maxBufferedBytes: 1000 });
        assert.strictEqual(config.logger.maxBufferedBytes, 1000);
    });

    it('maxBufferedBytes should be kept when the streams change', () => {
        config.update({ maxBufferedBytes: 1000 });
        config.update({ streams: [{ stream: new PassThrough() }] });
        assert.strictEqual(config.logger.maxBufferedBytes, 1000);
    });

    [0, -1, 1.5, NaN, Infinity, '1000', null, 512 * 1024 * 1024 + 1].forEach(maxBufferedBytes => {
        it(`maxBufferedBytes should reject ${typeof maxBufferedBytes} ${String(maxBufferedBytes)}`, () => {
            assert.throws(() => config.update({ maxBufferedBytes }), { name: 'ValidationError' });
            assert.strictEqual(config.maxBufferedBytes, 64 * 1024 * 1024);
        });
    });

    ['level', 'dump'].forEach(option => {
        ['invalid', 'INFO', 3, null].forEach(value => {
            it(`${option} should reject ${typeof value} ${String(value)}`, () => {
                const origValue = config[option];
                assert.throws(() => config.update({ [option]: value }), { name: 'ValidationError' });
                assert.strictEqual(config[option], origValue);
            });
        });
    });

    [
        { update: { dump: 'info', level: 'warn' }, desc: 'both levels' },
        { update: { level: 'fatal' }, desc: 'the log level' },
        { update: { dump: 'debug' }, desc: 'the dump level' },
    ].forEach(({ update, desc }) => {
        it(`should reject a dump level below the log level when updating ${desc}`, () => {
            assert.throws(() => config.update(update), {
                name: 'ValidationError',
                message: /"dump" level \w+ must not be below "level" \w+/,
            });
            assert.strictEqual(config.level, 'info');
            assert.strictEqual(config.dump, 'error');
        });
    });

    it('should accept a dump level equal to the log level', () => {
        config.update({ level: 'warn', dump: 'warn' });
        assert.strictEqual(config.level, 'warn');
        assert.strictEqual(config.dump, 'warn');
    });

    it('should accept raising both levels at once', () => {
        config.update({ level: 'error', dump: 'fatal' });
        assert.strictEqual(config.level, 'error');
        assert.strictEqual(config.dump, 'fatal');
    });

    [[], 'stdout', [process.stdout.write]].forEach(streams => {
        it(`streams should reject ${JSON.stringify(streams)}`, () => {
            const origLogger = config.logger;
            assert.throws(() => config.update({ streams }), { name: 'ValidationError' });
            assert.strictEqual(config.logger, origLogger);
        });
    });

    it('should change nothing when one option is invalid', () => {
        const origLogger = config.logger;
        assert.throws(
            () => config.update({ level: 'debug', streams: [{ stream: new PassThrough() }], maxBufferedBytes: -1 }),
            { name: 'ValidationError' },
        );
        assert.strictEqual(config.level, 'info');
        assert.strictEqual(config.logger, origLogger);
    });

    it('should ignore options set to undefined', () => {
        const origLogger = config.logger;
        config.update({ level: 'debug', dump: undefined, streams: undefined, maxBufferedBytes: undefined });
        assert.strictEqual(config.level, 'debug');
        assert.strictEqual(config.dump, 'error');
        assert.strictEqual(config.maxBufferedBytes, 64 * 1024 * 1024);
        assert.strictEqual(config.logger, origLogger, 'Expected logger not to have been rebuilt.');
    });

    it('should reject unknown options', () => {
        assert.throws(() => config.update({ level: 'debug', unknownOption: 42 }), {
            name: 'ValidationError',
            message: /"unknownOption" is not allowed/,
        });
        assert.strictEqual(config.level, 'info');
    });
});
