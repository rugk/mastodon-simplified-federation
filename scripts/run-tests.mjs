/* eslint-env node */
/**
 * Runs the tests of src/tests/ in Firefox and exits with an error if any fails.
 *
 * The tests need the WebExtension APIs, so they run on the tests page of the
 * add-on, loaded as a temporary add-on. Firefox is driven through WebDriver
 * BiDi, which it ships with, so this needs no dependency: only Node.js 22 or
 * later (for its built-in WebSocket) and Firefox 133 or later.
 *
 * Usage: node scripts/run-tests.mjs
 * The FIREFOX environment variable can name the Firefox executable.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ADDON_ID = "mastodon-auto-remote-follow@rugk.github.io";
// fixed, so that the tests page has a known URL
const ADDON_UUID = "00000000-0000-4000-8000-000000000001";
const TESTS_URL = `moz-extension://${ADDON_UUID}/tests/index.html`;
const SOURCE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");
const TIMEOUT = 120000;

/**
 * Starts Firefox and returns it with the WebDriver BiDi URL it listens on.
 *
 * @param {string} profileDir
 * @returns {Promise<{firefox: Object, url: string}>}
 */
function startFirefox(profileDir) {
    const firefox = spawn(process.env.FIREFOX || "firefox", [
        "--headless",
        "--no-remote",
        "--profile", profileDir,
        "--remote-debugging-port", "0",
    ], {
        stdio: ["ignore", "ignore", "pipe"],
        // needed to open the moz-extension: page of the tests
        env: Object.assign({}, process.env, {MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1"}),
    });

    return new Promise((resolve, reject) => {
        let output = "";
        const timer = setTimeout(() => reject(new Error(`Firefox did not start:\n${output}`)), 30000);
        firefox.on("error", reject);
        firefox.on("exit", (code) => reject(new Error(`Firefox exited with code ${code}:\n${output}`)));
        firefox.stderr.on("data", (data) => {
            output += data;
            const match = output.match(/WebDriver BiDi listening on (ws:\/\/\S+)/);
            if (match) {
                clearTimeout(timer);
                resolve({firefox, url: match[1]});
            }
        });
    });
}

/**
 * Opens a WebDriver BiDi session and returns a function to send commands.
 *
 * @param {string} url
 * @returns {Promise<function(string, Object): Promise<Object>>}
 */
async function connect(url) {
    const socket = new WebSocket(`${url}/session`);
    await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve);
        socket.addEventListener("error", () => reject(new Error(`Cannot connect to ${url}`)));
    });

    let lastId = 0;
    const pending = new Map();
    socket.addEventListener("message", (event) => {
        const message = JSON.parse(event.data);
        if (!pending.has(message.id)) {
            return; // an event
        }
        const {resolve, reject} = pending.get(message.id);
        pending.delete(message.id);
        if (message.type === "error") {
            reject(new Error(`${message.error}: ${message.message}`));
        } else {
            resolve(message.result);
        }
    });

    const send = (method, params) => new Promise((resolve, reject) => {
        lastId++;
        pending.set(lastId, {resolve, reject});
        socket.send(JSON.stringify({id: lastId, method, params}));
    });
    await send("session.new", {capabilities: {}});
    return send;
}

/**
 * Loads the tests page and returns the results once all tests have run.
 *
 * @param {function(string, Object): Promise<Object>} send
 * @returns {Promise<Array<{title: string, passed: boolean, error: string}>>}
 */
async function runTests(send) {
    await send("webExtension.install", {extensionData: {type: "path", path: SOURCE_DIR}});
    const {contexts} = await send("browsingContext.getTree", {});
    const context = contexts[0].context;
    await send("browsingContext.navigate", {context, url: TESTS_URL, wait: "complete"});

    const deadline = Date.now() + TIMEOUT;
    while (Date.now() < deadline) {
        const {result} = await send("script.evaluate", {
            expression: "window.testResults ? JSON.stringify(window.testResults) : null",
            target: {context},
            awaitPromise: false,
        });
        if (result.type === "string") {
            return JSON.parse(result.value);
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`The tests did not finish within ${TIMEOUT / 1000} s`);
}

/**
 * Runs the tests and prints the results.
 *
 * @returns {Promise<number>} the exit code
 */
async function main() {
    const profileDir = await mkdtemp(path.join(tmpdir(), "msf-tests-"));
    // gives the add-on a fixed internal UUID
    await writeFile(path.join(profileDir, "user.js"),
        `user_pref("extensions.webextensions.uuids", ${JSON.stringify(JSON.stringify({[ADDON_ID]: ADDON_UUID}))});\n`);

    const {firefox, url} = await startFirefox(profileDir);
    try {
        const send = await connect(url);
        const results = await runTests(send);

        for (const test of results) {
            console.log(`${test.passed ? "✓" : "✗"} ${test.title}`);
            if (!test.passed) {
                console.log(`    ${test.error}`);
            }
        }
        const failures = results.filter((test) => !test.passed).length;
        console.log(`\n${results.length - failures} passing, ${failures} failing`);
        return results.length > 0 && failures === 0 ? 0 : 1;
    } finally {
        firefox.removeAllListeners("exit");
        firefox.kill();
        await new Promise((resolve) => firefox.once("exit", resolve));
        await rm(profileDir, {recursive: true, force: true});
    }
}

main().then((code) => {
    process.exitCode = code;
}, (error) => {
    console.error(error);
    process.exitCode = 1;
});
