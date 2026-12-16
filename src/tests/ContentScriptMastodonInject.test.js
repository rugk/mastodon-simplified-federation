import "https://unpkg.com/mocha@5.2.0/mocha.js"; /* globals mocha */
import "https://unpkg.com/chai@4.1.2/chai.js"; /* globals chai */
import "https://unpkg.com/sinon@6.1.5/pkg/sinon.js"; /* globals sinon */

import { MASTODON_4, MASTODON_5, MASTODON_5_LATER_TOOT, PROFILE, PROFILE_4_3, PROFILE_4_5, page, ui } from "./fixtures/MastodonPages.js";

const CONTENT_SCRIPT = "/content_script/mastodonInject.js";

// frames of the current test, removed after it
const loadedFrames = [];

/**
 * Waits until the pending promises and DOM observers have run.
 *
 * @returns {Promise}
 */
function nextTask() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Loads the content script into a frame showing the given Mastodon page.
 *
 * The frame gets the path of the page, so the content script sees the same
 * location as on the real instance, and a fake browser.runtime.sendMessage.
 *
 * @param {string|null} content the content of the UI, see fixtures/MastodonPages.js
 * @param {string} path
 * @param {boolean} [loggedIn=false]
 * @returns {Promise<{frame: HTMLIFrameElement, sendMessage: Function}>}
 */
async function loadMastodonPage(content, path, loggedIn = false) {
    const frame = document.createElement("iframe");
    frame.src = "fixtures/blank.html";
    await new Promise((resolve) => {
        frame.addEventListener("load", resolve, {once: true});
        document.getElementById("testArea").appendChild(frame);
    });
    loadedFrames.push(frame);

    const frameWindow = frame.contentWindow;
    frameWindow.history.replaceState(null, "", path);
    frameWindow.document.body.innerHTML = page(content, loggedIn);

    const sendMessage = sinon.fake.resolves(undefined);
    Object.defineProperty(frameWindow, "browser", {
        value: {runtime: {sendMessage}},
        configurable: true,
        writable: true,
    });

    const script = frameWindow.document.createElement("script");
    script.src = CONTENT_SCRIPT;
    await new Promise((resolve, reject) => {
        script.addEventListener("load", resolve, {once: true});
        script.addEventListener("error", reject, {once: true});
        frameWindow.document.head.appendChild(script);
    });

    // the buttons are already there, so the injection only waits for promises
    await nextTask();

    return {frame, sendMessage};
}

/**
 * Returns the message the content script sends for the given path.
 *
 * @param {HTMLIFrameElement} frame
 * @param {string} path
 * @returns {Object}
 */
function interactionMessage(frame, path) {
    return {
        type: "triggerRemoteInteraction",
        url: new URL(path, frame.contentWindow.location.href).href,
    };
}

/**
 * Returns the buttons of the given selector in the frame.
 *
 * @param {HTMLIFrameElement} frame
 * @param {string} selector
 * @returns {HTMLElement[]}
 */
function getButtons(frame, selector) {
    return Array.from(frame.contentDocument.querySelectorAll(selector));
}

describe("content script: mastodonInject", function () {
    afterEach(function () {
        loadedFrames.splice(0).forEach((frame) => frame.remove());
    });

    describe("Mastodon 5", function () {
        it("redirects reply, boost, favourite and bookmark", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_5.accountTimeline, "/@alice");
            const [reply, boost, favourite, , bookmark] = getButtons(frame, "article[data-id='110000000000000001'] ._comp_status__actions button");

            for (const button of [reply, boost, favourite, bookmark]) {
                button.click();
            }

            const expected = interactionMessage(frame, "/interact/110000000000000001");
            chai.assert.deepEqual(sendMessage.args, [[expected], [expected], [expected], [expected]]);
        });

        it("also redirects clicks on the content of a button", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_5.accountTimeline, "/@alice");
            const [reply] = getButtons(frame, "article[data-id='110000000000000001'] ._comp_status__actions button");

            reply.querySelector("._comp_button__label span span").click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000001")]]);
        });

        it("does not redirect share and more, which work when logged out", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_5.accountTimeline, "/@alice");
            const buttons = getButtons(frame, "article[data-id='110000000000000001'] ._comp_status__actions button");

            buttons[3].click(); // share
            buttons[5].click(); // more

            sinon.assert.notCalled(sendMessage);
        });

        it("uses the ID of the original toot for a boost", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_5.accountTimeline, "/@alice");
            const [reply] = getButtons(frame, "article[data-id='110000000000000009'] ._comp_status__actions button");

            reply.click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000002")]]);
        });

        it("redirects the buttons of a toot opened on its own page", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_5.status, "/@alice/110000000000000001");
            const [, , favourite] = getButtons(frame, "._comp_status__actions button");

            favourite.click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000001")]]);
        });
    });

    describe("Mastodon 4", function () {
        it("redirects the buttons of public and unlisted toots", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_4.accountTimeline, "/@alice");

            getButtons(frame, "[data-id='110000000000000001'] button[title='Reply']")[0].click();
            getButtons(frame, "[data-id='110000000000000003'] button[title='Favorite']")[0].click();

            chai.assert.deepEqual(sendMessage.args, [
                [interactionMessage(frame, "/interact/110000000000000001")],
                [interactionMessage(frame, "/interact/110000000000000003")],
            ]);
        });

        it("uses the page URL for the toot opened on its own page", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_4.status, "/@alice/110000000000000001");

            getButtons(frame, ".detailed-status__action-bar button[title='Boost']")[0].click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000001")]]);
        });

        it("uses the ID of a reply shown below the toot", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_4.status, "/@alice/110000000000000001");

            getButtons(frame, "[data-id='110000000000000004'] button[title='Reply']")[0].click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000004")]]);
        });
    });

    describe("Follow button", function () {
        it("redirects the Follow button of both layouts (Mastodon 4.6 and later)", async function () {
            const {frame, sendMessage} = await loadMastodonPage(PROFILE, "/@alice");
            const followButtons = getButtons(frame, "button._comp_account_header__followButton");

            for (const button of followButtons) {
                button.click();
            }

            const expected = interactionMessage(frame, "/users/@alice/remote_follow");
            chai.assert.deepEqual(sendMessage.args, [[expected], [expected]]);
        });

        it("redirects the Follow button and not copy link and menu (Mastodon 4.3 and 4.4)", async function () {
            const {frame, sendMessage} = await loadMastodonPage(PROFILE_4_3, "/@alice");
            const [copyLink, menu, follow] = getButtons(frame, ".account__header__tabs__buttons button");

            copyLink.click();
            menu.click();
            sinon.assert.notCalled(sendMessage);

            follow.click();
            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/users/@alice/remote_follow")]]);
        });

        it("redirects the Follow button of both layouts and not copy link and menu (Mastodon 4.5)", async function () {
            const {frame, sendMessage} = await loadMastodonPage(PROFILE_4_5, "/@alice");

            for (const button of getButtons(frame, ".account__header__buttons button.icon-button")) {
                button.click();
            }
            sinon.assert.notCalled(sendMessage);

            for (const button of getButtons(frame, ".account__header__buttons button.button")) {
                button.click();
            }
            const expected = interactionMessage(frame, "/users/@alice/remote_follow");
            chai.assert.deepEqual(sendMessage.args, [[expected], [expected]]);
        });
    });

    describe("buttons added later", function () {
        it("redirects the buttons of a page rendered after the script has loaded", async function () {
            const {frame, sendMessage} = await loadMastodonPage(null, "/@alice");

            frame.contentDocument.getElementById("mastodon").innerHTML = ui(MASTODON_5.accountTimeline);
            await nextTask();
            getButtons(frame, "article[data-id='110000000000000001'] ._comp_status__actions button")[0].click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000001")]]);
        });

        it("redirects the buttons of toots added to the timeline later", async function () {
            const {frame, sendMessage} = await loadMastodonPage(MASTODON_5.accountTimeline, "/@alice");

            frame.contentDocument.querySelector("[role='feed']").insertAdjacentHTML("beforeend", MASTODON_5_LATER_TOOT);
            await nextTask();
            getButtons(frame, "article[data-id='110000000000000005'] ._comp_status__actions button")[0].click();

            chai.assert.deepEqual(sendMessage.args, [[interactionMessage(frame, "/interact/110000000000000005")]]);
        });
    });

    describe("logged in", function () {
        it("leaves the buttons alone when logged in", async function () {
            const {frame, sendMessage} = await loadMastodonPage(PROFILE + MASTODON_5.accountTimeline, "/@alice", true);

            for (const button of getButtons(frame, "button")) {
                button.click();
            }

            sinon.assert.notCalled(sendMessage);
        });
    });
});
