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

    it('log level should be updateable', done => {
        config.update({ level: 'debug' });
        assert.strictEqual(config.level, 'debug', "Expected config's log level to be updated.");
        done();
    });

    it('dump threshold should be updateable', done => {
        const origDump = config.dump;
        assert.notStrictEqual(origDump, 'warn', 'Expected original config.dump to differ from value to update.');
        config.update({ dump: 'warn' });
        assert.strictEqual(config.dump, 'warn', "Expected config's dump threshold to be updated.");
        done();
    });

    it('should not be modified by an empty config object', done => {
        const origLevel = config.level;
        const origDump = config.dump;
        const origLogger = config.logger;
        const origStreams = config.streams;
        config.update({});
        assert.deepStrictEqual(origLevel, config.level, 'Expected logging level not to have changed.');
        assert.deepStrictEqual(origDump, config.dump, 'Expected dump threshold not to have changed.');
        assert.strictEqual(origLogger, config.logger, 'Expected logger not to have changed.');
        assert.deepStrictEqual(origStreams, config.streams, 'Expected streams not to have changed.');
        done();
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
        assert.throws(() => config.update({ level: 'debug', streams: [{ stream: new PassThrough() }], dump: 3 }), {
            name: 'ValidationError',
        });
        assert.strictEqual(config.level, 'info');
        assert.strictEqual(config.logger, origLogger);
    });

    it('should ignore options set to undefined', () => {
        const origLogger = config.logger;
        config.update({ level: 'debug', dump: undefined, streams: undefined });
        assert.strictEqual(config.level, 'debug');
        assert.strictEqual(config.dump, 'error');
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
