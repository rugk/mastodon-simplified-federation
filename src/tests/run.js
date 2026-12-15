import "https://unpkg.com/mocha@5.2.0/mocha.js"; /* globals mocha */

/* tests */
import "./CommonMastodon.test.js";
import "./CommonMastodonApi.test.js";
import "./ContentScriptMastodonInject.test.js";

mocha.checkLeaks();
const runner = mocha.run();

// results for scripts/run-tests.mjs, which runs the tests in CI
const results = [];
runner.on("pass", (test) => results.push({title: test.fullTitle(), passed: true}));
runner.on("fail", (test, error) => results.push({title: test.fullTitle(), passed: false, error: String(error)}));
runner.on("end", () => {
    window.testResults = results;
});
