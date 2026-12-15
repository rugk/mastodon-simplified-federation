import "https://unpkg.com/mocha@5.2.0/mocha.js"; /* globals mocha */

/* tests */
import "./CommonMastodon.test.js";
import "./CommonMastodonApi.test.js";
import "./ContentScriptMastodonInject.test.js";

mocha.checkLeaks();
mocha.run();
