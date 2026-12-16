import type { LevelDef } from '../types'
import { Frontend1 } from './level1'
import { Frontend2 } from './level2'
import { Frontend3 } from './level3'

export const frontend: LevelDef[] = [
  {
    id: 11,
    path: 'frontend',
    step: 1,
    rank: 'Intern',
    headline: 'Customers see a white page',
    alarm: 'The page opens and stays empty. Every server says it is healthy.',
    teaser: 'One thing is wrong, and it happens on the customer’s side.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [10, 50], tall: [50, 9] },
      { id: 'page', name: 'The page', wide: [38, 50], tall: [50, 36] },
      { id: 'copies', name: 'File copies', wide: [67, 24], tall: [26, 66] },
      { id: 'server', name: 'Web servers', wide: [88, 50], tall: [32, 91] },
      { id: 'chat', name: 'HelloChat', wide: [67, 80], tall: [78, 66] },
    ],
    edges: [
      ['customers', 'page'],
      ['page', 'copies'],
      ['copies', 'server'],
      ['page', 'chat'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'copies', label: 'Send every area a fresh copy of the page', minutes: 2, again: true },
      { id: 'chat', label: 'Remove the chat button', minutes: 3 },
      { id: 'restart', label: 'Restart the web servers', minutes: 2, again: true },
    ],
    causes: [
      { id: 'stale', label: 'Old copies of the start page asked for files that no longer exist' },
      { id: 'crash', label: 'The new code crashed on data it did not expect' },
      { id: 'chat', label: 'The page waited for another company’s script' },
      { id: 'network', label: 'The internet was down in part of the city' },
      { id: 'load', label: 'The web servers had too much work' },
    ],
    stories: {
      stale: {
        title: 'Asking for files that are gone',
        happened:
          'The release gave every script a new name and deleted the old ones. Most areas still had a [[copy|CDN]] of the old start page, and that page asked for the old names. No script, so no page. The North had fetched a new copy, so it worked there.',
        clue: 'The browser could not find its script file, and the problem stopped at the border of one area.',
        prevent: 'Keep the files of the last few releases, and never let the start page itself be stored for long. Undoing the release alone only moves the problem to the area with the new copy.',
        proof: ['page.logs', 'page.steps', 'copies.graphs', 'customers.areas'],
        par: 18000,
        hints: [
          'The servers are fine. Ask the browser what went wrong.',
          'Is every part of the city affected in the same way?',
          'The start page and the script files are from different releases.',
        ],
      },
      crash: {
        title: 'The restaurant without a photo',
        happened:
          'The new cards read the address of a photo without checking that there is one. Anyone with a photo-less restaurant nearby hit an error, and one error while drawing took the whole page down.',
        clue: 'The browser log named the exact component, and the error began the minute the release went live.',
        prevent: 'Test with missing data, and put an [[error boundary]] around each card so that one broken card cannot empty the page.',
        proof: ['page.logs', 'page.steps'],
        par: 16000,
        hints: [
          'The servers are fine. Ask the browser what went wrong.',
          'Files arrive and the script starts. Then it stops. On what?',
          'The new code expects every restaurant to have a photo.',
        ],
      },
      chat: {
        title: 'Held up by a chat button',
        happened:
          'The chat button comes from another company, and it was loaded at the very top of the page. When their server became slow, every browser waited for it before showing anything. Nobody at PizzaNow had changed a thing.',
        clue: 'There was no release tonight, and nearly all of the loading time went into one outside file.',
        prevent: 'Load outside scripts with “async” or “defer” so the page never waits for them, and keep a switch to turn each one off.',
        proof: ['page.steps', 'page.logs', 'chat.graphs'],
        par: 23000,
        hints: [
          'Nothing was released tonight. What on the page is not ours?',
          'Watch one page load, step by step, and see where the time goes.',
          'The page waits for the chat button. Do customers need it to order?',
        ],
      },
    },
    guide: {
      variant: 'crash',
      steps: [
        { open: 'page.logs', say: 'The servers are fine, so the problem is on the customer’s phone. Read the errors there: open the lit clue below.' },
        { open: 'changes', say: 'The same error again and again: the code of the restaurant card wants the address of something that is not there, and the whole page stops. Is that code new? Open the recent changes.' },
        { fix: 'rollback', say: 'Release 88 put photos on the restaurant cards, right before the errors began. Restaurants without a photo break it. Undo the release.' },
      ],
    },
    make: (v, s) => new Frontend1(v, s),
  },
  {
    id: 12,
    path: 'frontend',
    step: 2,
    rank: 'Junior',
    headline: 'People tap and nothing happens',
    alarm: 'The menu appears, but buttons do not react and customers give up. The API answers in a tenth of a second.',
    teaser: 'Three things changed tonight. Two of them are innocent.',
    settle: 110,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [12, 50], tall: [50, 11] },
      { id: 'page', name: 'Menu page', wide: [46, 50], tall: [50, 45] },
      { id: 'files', name: 'File copies', wide: [84, 24], tall: [26, 84] },
      { id: 'api', name: 'API', wide: [84, 76], tall: [75, 84] },
    ],
    edges: [
      ['customers', 'page'],
      ['page', 'files'],
      ['page', 'api'],
    ],
    actions: [
      { id: 'reload', label: 'Make every open page reload', minutes: 2, again: true },
      { id: 'rollback', label: 'Undo the last release (the map)', minutes: 3 },
      { id: 'lazy', label: 'Download the map only when it is opened', minutes: 4 },
      { id: 'banner', label: 'Turn off the offer banner', minutes: 2 },
      { id: 'drivers', label: 'Undo the driver update setting', minutes: 3 },
      { id: 'copies', label: 'Replace the file copies', minutes: 2, again: true },
      { id: 'servers', label: 'Add 3 more API servers', minutes: 4 },
    ],
    causes: [
      { id: 'heavy', label: 'The page’s script became too large for phones' },
      { id: 'rerender', label: 'The page kept drawing itself again without need' },
      { id: 'pileup', label: 'Pages got slower the longer they stayed open' },
      { id: 'api', label: 'The API was too slow' },
      { id: 'traffic', label: 'Far more customers than usual came at once' },
    ],
    stories: {
      heavy: {
        title: 'A whole country in your pocket',
        happened:
          'The new map came with every street in the country, so the [[bundle]] grew from 0.6 to 9 MB. On a phone that took about 20 seconds to download and several more to read. The menu was visible, but no button worked until it was done.',
        clue: 'The script’s size jumped with the release, and only phones gave up. Once a page was ready, taps were quick.',
        prevent: 'Set a size limit that stops a release when the script grows too much, and load heavy parts only when someone needs them.',
        proof: ['files.graphs', 'page.profile'],
        par: 19000,
        hints: [
          'Who is affected: everybody, or only some devices?',
          'Taps are quick once the page is ready. So what are people waiting for?',
          'Look at the size of what a phone has to download.',
        ],
      },
      rerender: {
        title: 'Ten new menus a second',
        happened:
          'The countdown was part of the menu page itself. Each tenth of a second it changed, and the page [[drew the whole menu again|re-render]]. A laptop could keep up. A phone needed more time for one drawing than it had, so taps waited in line for ever.',
        clue: 'Phones were fully busy from the moment a page opened, and they spent nearly all of that time drawing the menu.',
        prevent: 'Keep things that change often in their own small component, so that only the clock is drawn again and not the menu around it.',
        proof: ['page.profile', 'page.graphs'],
        par: 17000,
        hints: [
          'The network is fine, so look at the phone itself.',
          'It is just as bad on a page that has only just opened.',
          'See what a phone spends its time on. Who asked for that?',
        ],
      },
      pileup: {
        title: 'The page that never let go',
        happened:
          'Each driver update added a new [[listener]] and never removed the old one. With an update every second, a page had 600 of them after ten minutes, and all of them ran each time. A reload helped until they piled up again.',
        clue: 'New pages were quick and old pages were frozen. The trouble had been growing since the setting changed, well before the last release.',
        prevent: 'Remove every listener when its part of the page is gone or drawn again, and test with a page that has been open for an hour, not a minute.',
        proof: ['page.profile', 'page.ages', 'page.graphs'],
        par: 17000,
        hints: [
          'The release is the easy suspect. Did the trouble start all at once?',
          'Compare a page that just opened with one that has been open for a while.',
          'Something adds up while a page is open. Which change runs all the time?',
        ],
      },
    },
    make: (v, s) => new Frontend2(v, s),
  },
  {
    id: 13,
    path: 'frontend',
    step: 3,
    rank: 'Engineer',
    headline: 'Customers can’t pay, yet all is green',
    alarm: 'Customers reach checkout and get stuck. The payment company, the login service and the API all report that they are healthy.',
    teaser: 'Every part works. Together they do not.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [12, 50], tall: [50, 9] },
      { id: 'page', name: 'Checkout page', wide: [45, 50], tall: [50, 37] },
      { id: 'form', name: 'Payment form', wide: [84, 16], tall: [26, 66] },
      { id: 'login', name: 'Login service', wide: [84, 50], tall: [76, 66] },
      { id: 'api', name: 'API', wide: [84, 84], tall: [50, 90] },
    ],
    edges: [
      ['customers', 'page'],
      ['page', 'form'],
      ['page', 'login'],
      ['page', 'api'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'signout', label: 'Sign everyone out and clear cookies', minutes: 2, again: true },
      { id: 'rules', label: 'Undo the security team’s change', minutes: 3 },
      { id: 'test', label: 'Stop the marketing test', minutes: 3 },
      { id: 'logins', label: 'Make logins last 24 hours again', minutes: 3 },
      { id: 'share', label: 'Renew a login once, not once per request', minutes: 5 },
      { id: 'backup', label: 'Switch to the backup payment company', minutes: 6 },
      { id: 'restart', label: 'Restart the API servers', minutes: 2, again: true },
    ],
    causes: [
      { id: 'rules', label: 'Our own security rules made the browser block the payment form' },
      { id: 'cookie', label: 'A cookie grew until the API refused the requests' },
      { id: 'renewal', label: 'Several requests renewed the same login at once' },
      { id: 'company', label: 'The payment company was down' },
      { id: 'button', label: 'The new pay button was broken' },
      { id: 'limit', label: 'The API had too much work' },
    ],
    stories: {
      rules: {
        title: 'Locked out by our own list',
        happened:
          'The [[new rules|allowed list]] tell the browser which addresses a page may load. The payment company’s address was not on the list, so each browser refused to show the form. The company never received a request, which is why they saw nothing wrong.',
        clue: 'The payment company was healthy but had stopped sending forms, and the browser log said who blocked them.',
        prevent: 'Try new rules in “report only” mode first. Browsers then tell you what they would block, without blocking it. A backup company would not help, because it is not on the list either.',
        proof: ['page.logs', 'page.compare'],
        par: 22000,
        hints: [
          'The payment company is healthy. Are they even getting our requests?',
          'If a request never leaves the browser, only the browser can tell you why.',
          'Something tells the browser what it may load. That changed tonight.',
        ],
      },
      cookie: {
        title: 'The cookie that ate the checkout',
        happened:
          'The marketing test wrote every menu a customer looked at into one [[cookie]]. Browsers send cookies along with each request. After about 36 menus the request was over the 8 KB limit and the API refused it without reading it. The best customers were hit first.',
        clue: 'Some customers could pay and others could not. The only difference was how much their browsers sent.',
        prevent: 'Store a short ID in the cookie and keep the list on the server. Also count requests that are refused early, because they often do not show up as errors.',
        proof: ['page.compare', 'api.logs', 'page.logs'],
        par: 16000,
        hints: [
          'Some people can still pay. How are they different?',
          'Compare a customer who could pay with one who could not.',
          'What the browser sends keeps growing. Which change could do that?',
        ],
      },
      renewal: {
        title: 'Four keys for one door',
        happened:
          'Logins became so short that most had ended by checkout. The page sends four requests at once, and each one tried to renew the login with the same one-time key. The first worked. The second looked like a thief, so the login service [[signed the customer out|token]] to be safe. Engineers call this a race condition.',
        clue: 'The login log said keys were used twice, and customers who failed had renewed their login several times in one moment.',
        prevent: 'Let the first request renew the login while the others wait for it. Test what happens when a login ends in the middle of a visit.',
        proof: ['login.logs', 'login.graphs', 'page.compare'],
        par: 20000,
        hints: [
          'It fails for people who took their time. What runs out while you choose a pizza?',
          'The login service is healthy, but is it saying no to anybody?',
          'The page sends four requests at once. What if all four find the login has ended?',
        ],
      },
    },
    make: (v, s) => new Frontend3(v, s),
  },
]
