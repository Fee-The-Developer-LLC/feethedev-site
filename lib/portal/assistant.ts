/**
 * The assistant on a client's dashboard: what to do next, how to do each task,
 * and an answer to a typed question.
 *
 * It is not an AI model. It picks from the guides written here, using only what
 * this client's dashboard has, so it never makes up a step. A question with no
 * guide is offered to Fee The Developer as a message.
 *
 * The Google steps were read on 2026-12-27 from Google's help pages, under
 * https://support.google.com/: accounts/answer/1721977 and 185839 and 41078,
 * mail/answer/6078445, calendar/answer/37135 and 72143, a/users/answer/9310154,
 * chat/answer/7653963 and 12176589, tasks/answer/7675772. Read the page again
 * before changing a step. The connector steps are in ai-app-steps.ts.
 *
 * Pure: scripts/portal-assistant.test.mjs loads it in Node.
 */
import { appGuides, step, type Step } from '@/lib/portal/ai-app-steps';
import { WORKSPACE_ADMIN, type TaskItem } from '@/lib/portal/connections';

export const ASSISTANT_LIMITS = { question: 300, next: 4 } as const;

export type AssistantConnector = {
  id: string;
  name: string;
  address: string;
  signIn: boolean;
};

/** What this client's dashboard has. Guides for anything else are left out. */
export type AssistantContext = {
  hasProject: boolean;
  /** False while messaging is not switched on. */
  messages: boolean;
  unread: number;
  /** Null when the Connections box is off. */
  tasks: TaskItem[] | null;
  connectors: AssistantConnector[];
  /** Ids of the AI apps the studio marked for this client. */
  apps: readonly string[];
  /** Null when the Site editor box is off. */
  siteEditor: {
    ready: boolean;
    publishMode: 'client' | 'studio';
    autoDeploy: boolean;
    draft: 'open' | 'waiting' | null;
  } | null;
  links: boolean;
  payments: boolean;
  plan: boolean;
  /** Whether the site answered when the page loaded. Null when not checked. */
  siteAnswered: boolean | null;
};

export type Guide = {
  id: string;
  title: string;
  steps: Step[];
  note?: string;
  /** The part of the dashboard it is about. */
  place?: { href: `#${string}`; label: string };
  /** Only a person can settle this one, so sending it comes first. */
  person?: boolean;
};

type Matched = Guide & { match: Record<string, number> };

const place = (id: string, label: string) => ({
  href: `#${id}` as const,
  label: `Go to ${label}`,
});
const MARK_DONE = step('Come back here and select Mark done on the task.');
const OWN_ADDRESS =
  'Use the business address Fee The Developer set up for you, not a personal Gmail address.';

/** Steps for the ready-made Google Workspace tasks, by task key. */
function workspaceGuides(): Matched[] {
  return [
    {
      id: 'gw-sign-in',
      title: 'Sign in to your Google Workspace account',
      steps: [
        step(
          'Open ',
          {
            text: 'accounts.google.com',
            href: 'https://accounts.google.com/',
          },
          '.',
        ),
        step(
          'If another Google account is already open, select your picture or initial at the top right, then Add account.',
        ),
        step('Enter your business address, then your password.'),
        step(
          'Follow what Google shows. The first time, it may ask you to accept its terms or choose a new password.',
        ),
      ],
      note: `${OWN_ADDRESS} If you do not have the address or its password, write to your Google Workspace administrator, ${WORKSPACE_ADMIN}, or send a message.`,
      match: { signin: 3, google: 3, workspace: 4, account: 2, setup: 1 },
    },
    {
      id: 'gw-gmail',
      title: 'Open your business email in Gmail',
      steps: [
        step('Open ', { text: 'Gmail', href: 'https://mail.google.com/' }, '.'),
        step(
          'Select your picture or initial at the top right and check it shows your business address. If not, pick that account, or select Add account.',
        ),
        step(
          'To check that mail arrives, send yourself an email from another address.',
        ),
      ],
      note: 'If the test email does not arrive, look in Spam, then send Fee The Developer a message.',
      match: { gmail: 5, email: 4, google: 1, workspace: 1, open: 1, setup: 1 },
    },
    {
      id: 'gw-calendar',
      title: 'Open Google Calendar',
      steps: [
        step(
          'On a computer, open ',
          { text: 'Google Calendar', href: 'https://calendar.google.com/' },
          ' and sign in with your business address.',
        ),
        step(
          'To add something, select Create at the top left, then Event. Give it a title and a time, then select Save.',
        ),
        step(
          'To answer an invitation, select the event, then Yes, No or Maybe.',
        ),
      ],
      match: {
        calendar: 5,
        event: 3,
        invite: 3,
        schedule: 2,
        meeting: 2,
        google: 1,
        workspace: 1,
      },
    },
    {
      id: 'gw-drive',
      title: 'Open your shared drive',
      steps: [
        step(
          'On a computer, open ',
          {
            text: 'Google Drive',
            href: 'https://drive.google.com/drive/shared-drives',
          },
          ' and sign in with your business address.',
        ),
        step('On the left, select Shared drives.'),
        step('Double-click your shared drive to open it.'),
      ],
      note: 'Shared drives only show for your business account. If yours is not there, Fee The Developer has to add you: send a message.',
      match: { drive: 5, shared: 2, folder: 3, google: 1, workspace: 1 },
    },
    {
      id: 'gw-chat',
      title: 'Open Google Chat',
      steps: [
        step(
          'Open ',
          { text: 'Google Chat', href: 'https://chat.google.com/' },
          ' and sign in with your business address.',
        ),
        step(
          'To find a space you were invited to, select New chat on the left, then Browse spaces. Your invitations are at the top.',
        ),
        step('Select a conversation to read it and reply.'),
      ],
      note: 'This is Google Chat. Messages to Fee The Developer are in Messages on this dashboard.',
      match: { gchat: 6, space: 3, google: 1, workspace: 1 },
    },
    {
      id: 'gw-tasks',
      title: 'Open Google Tasks',
      steps: [
        step(
          'Open ',
          { text: 'Google Tasks', href: 'https://tasks.google.com/' },
          ' and sign in with your business address.',
        ),
        step(
          'To add one from Google Calendar, select Create at the top left, then Task. Fill it in, then select Save.',
        ),
        step('A task with a date also shows on your Google Calendar.'),
      ],
      note: 'Your to-do list from Fee The Developer is in Connections on this dashboard, not in Google Tasks.',
      match: { gtasks: 6, task: 2, google: 2, workspace: 1 },
    },
  ];
}

function editorGuides(context: AssistantContext): Matched[] {
  const editor = context.siteEditor;
  if (!editor) return [];
  const go = place('site-editor', 'Site editor');
  if (!editor.ready) {
    return [
      {
        id: 'editor-not-ready',
        title: 'Your Site editor is still being connected',
        steps: [
          step(
            'Fee The Developer is connecting your site. Colors and pictures can be changed in the Site editor once that is done.',
          ),
          step(
            'Until then, ',
            { text: 'request a change', href: '#request-change' },
            ' and it is done for you.',
          ),
        ],
        place: go,
        match: { color: 5, picture: 4, publish: 5, draft: 5, change: 1 },
      },
    ];
  }
  const own = editor.publishMode === 'client';
  const finish = own
    ? step('Select Publish to my site, then Yes, publish.')
    : step('Select Send to Fee The Developer, who publishes it.');
  const live = editor.autoDeploy
    ? 'Your site updates by itself after that.'
    : 'Fee The Developer then puts it live.';
  const waiting = editor.draft
    ? 'You already have a draft. Publish it or discard it first: there is one draft at a time.'
    : '';
  const note = [waiting, own ? live : ''].filter(Boolean).join(' ');
  return [
    {
      id: 'editor-colors',
      title: 'Change the colors on your site',
      steps: [
        step('In the Site editor, select Open the editor.'),
        step(
          'Under Colors, pick a new color, or type its code: a # and six letters or numbers.',
        ),
        step('Select Save draft. Nothing on your site has changed yet.'),
        finish,
      ],
      note: note || undefined,
      place: go,
      match: { color: 5, change: 1, update: 1, site: 1, theme: 4 },
    },
    {
      id: 'editor-pictures',
      title: 'Replace a picture on your site',
      steps: [
        step('In the Site editor, select Open the editor.'),
        step(
          'Under Pictures, find the one to replace. See it now shows the picture that is there today.',
        ),
        step(
          'Choose your new file. Keep the same type and about the same shape, up to 2 MB.',
        ),
        step('Select Save draft. Nothing on your site has changed yet.'),
        finish,
      ],
      note: [
        note,
        'Only pictures listed there can be replaced. To add a new one, request a change.',
      ]
        .filter(Boolean)
        .join(' '),
      place: go,
      match: { picture: 4, change: 2, update: 2, upload: 2, site: 2 },
    },
    {
      id: 'editor-publish',
      title: own ? 'Publish your draft' : 'Send your draft to be published',
      steps: [
        step('Open the Site editor and read what the draft changes.'),
        finish,
        step(
          'Later, select Open my site to see it. Refresh the page if the old one still shows.',
        ),
      ],
      note: own ? live : 'Fee The Developer publishes it or tells you why not.',
      place: go,
      match: { publish: 5, draft: 4, live: 3, deploy: 5, site: 1, merge: 5 },
    },
    {
      id: 'editor-undo',
      title: 'Undo a change to your site',
      steps: [
        step(
          'Not published yet: open the Site editor, select Discard draft, then Yes, discard.',
        ),
        step(
          'Already published: make the change again with the old color or picture, or ask Fee The Developer to put it back.',
        ),
      ],
      place: go,
      match: { undo: 6, discard: 6, draft: 2, change: 1 },
    },
  ];
}

const APP_WORDS = ['claude', 'chatgpt', 'gemini', 'grok', 'muse'];

/** One guide for each connector in each AI app. The studio's own comes last. */
function connectorGuides(context: AssistantContext): Matched[] {
  const connectors = [...context.connectors].sort(
    (a, b) => Number(a.id === 'ftd-mcp') - Number(b.id === 'ftd-mcp'),
  );
  if (connectors.length === 0) return [];
  // Without the Connections box, the same steps are under "Your services".
  const go = context.tasks
    ? place('connections', 'Connections')
    : place('services', 'Your services');
  const list = connectors.flatMap((connector) =>
    appGuides(connector).map((app): Matched => {
      const words = connector.name.toLowerCase().split(/[^a-z0-9]+/);
      return {
        id: `connect-${app.id}:${connector.id}`,
        title: `Connect ${app.label} to ${connector.name}`,
        steps:
          app.id === 'muse'
            ? app.steps
            : [
                {
                  parts: ['Copy this address:'],
                  copy: {
                    what: 'Address',
                    about: `for ${connector.name}`,
                    text: connector.address,
                  },
                },
                ...app.steps,
              ],
        note: app.note,
        place: go,
        match: {
          [app.id]: 5,
          connect: 2,
          connector: 1,
          setup: 1,
          // Naming the connector picks it; otherwise the first one is shown.
          ...(connectors.length > 1 &&
            words.includes('developer') && { developer: 1 }),
          ...(connectors.length > 1 &&
            words.includes('company') && { company: 1 }),
        },
      };
    }),
  );
  return [
    ...list,
    {
      id: 'connector-trouble',
      title: 'A connector is not working',
      steps: [
        step(
          'Check the connector is turned on in the chat you are using. In ChatGPT and Gemini, type @ and pick it.',
        ),
        step(
          'Check the address is the whole one: copy it again from this dashboard and compare.',
        ),
        step('If the app asks you to sign in, sign in with your own account.'),
        step('Still not working: remove it in the app and add it again.'),
      ],
      note: 'If that does not fix it, send a message with the app you use and the words it shows.',
      place: go,
      match: {
        broken: 5,
        connector: 2,
        connect: 1,
        ...Object.fromEntries(APP_WORDS.map((word) => [word, 2])),
      },
    },
    {
      id: 'connectors',
      title: 'Connect an AI app',
      steps: [
        step(
          'A connector lets your AI app use your business tools from a chat.',
        ),
        step(
          'Pick the app you use: Claude, ChatGPT, Gemini, Grok or Muse. Copy the connector address and follow that app’s steps.',
        ),
        step(
          'For the steps here, ask me about the app by name, such as “connect ChatGPT”.',
        ),
      ],
      place: go,
      match: { connector: 5, connect: 3, ai: 3, app: 2, setup: 1 },
    },
  ];
}

/** Every guide that fits this client's dashboard. Earlier wins a tie. */
function matchedGuides(context: AssistantContext): Matched[] {
  const change = context.hasProject;
  const list: (Matched | false)[] = [
    {
      id: 'ask-person',
      title: 'Fee The Developer answers this one',
      steps: [
        step(
          'Prices, refunds, cancelling and agreements are settled with Fee The Developer directly.',
        ),
        step('Send your question below. The reply comes back in Messages.'),
      ],
      person: true,
      match: { cancel: 7, refund: 7, price: 6, contract: 6 },
    },
    {
      id: 'bigger-change',
      title: 'Bigger changes go to Fee The Developer',
      steps: [
        step(
          'New features, a rebuild, your domain, accounts for new people, and anything with keys, secrets or a database are done by Fee The Developer.',
        ),
        change
          ? step(
              'Use ',
              { text: 'Request a change', href: '#request-change' },
              ' and say what you want it to do.',
            )
          : step('Send what you want below.'),
      ],
      note: 'Never put a password or a key in a message or a request.',
      person: !change,
      place: change ? place('request-change', 'Request a change') : undefined,
      match: {
        backend: 7,
        secret: 7,
        domain: 7,
        rebuild: 7,
        feature: 4,
        checkout: 6,
        staff: 7,
      },
    },
    ...connectorGuides(context),
    ...editorGuides(context),
    context.payments && {
      id: 'payments',
      title: 'See your balance and next payment',
      steps: [
        step(
          'Open Payments. It shows what you have paid, what is left and the next payment date.',
        ),
        step('Payments so far lists each one Fee The Developer has recorded.'),
        step(
          'To make a payment, or if one is missing, send Fee The Developer a message. Nothing is charged from this dashboard.',
        ),
      ],
      place: place('payments', 'Payments'),
      match: { payment: 5, balance: 5, owe: 6, invoice: 5, due: 3, next: 1 },
    },
    context.plan && {
      id: 'plan',
      title: 'See your plan',
      steps: [
        step('Open Plan. It shows the plan you are on and your choices.'),
      ],
      place: place('plan', 'Plan'),
      match: { plan: 5, subscription: 5, payment: 2 },
    },
    {
      id: 'site-trouble',
      title: 'Something is wrong with your site',
      steps: [
        step(
          'Look at Site wellness. It says whether your site answered when this page loaded. Refresh to check again.',
        ),
        step('Open your site on another device, or in a private window.'),
        step(
          'Still wrong: send a message with the page address and what you see.',
        ),
      ],
      place: change ? place('site-wellness-panel', 'Site wellness') : undefined,
      match: { down: 6, broken: 5, slow: 5, health: 5, site: 1 },
    },
    change && {
      id: 'request-change',
      title: 'Request a change to your site',
      steps: [
        step(
          'Open Request a Change and give it a short title, such as “Update hours on the contact page”.',
        ),
        step(
          'Say what it says now and what it should say. Add the page link and any files under the optional part.',
        ),
        step(
          'Select Submit Request. Follow it under ',
          { text: 'Change Requests', href: '#requests' },
          '.',
        ),
      ],
      place: place('request-change', 'Request a change'),
      match: {
        change: 3,
        update: 3,
        request: 3,
        add: 2,
        words: 4,
        form: 5,
        product: 4,
        page: 3,
        number: 3,
        color: 2,
        picture: 2,
        site: 1,
        feature: 2,
      },
    },
    {
      id: 'track-request',
      title: 'See where your request stands',
      steps: [
        step(
          'Open Change Requests. Each one shows its status, from received to done.',
        ),
        step('A studio note under a request is Fee The Developer’s reply.'),
      ],
      place: place('requests', 'Change Requests'),
      match: { status: 5, track: 5, request: 3 },
    },
    change && {
      id: 'upload',
      title: 'Send files, photos or a logo',
      steps: [
        step('Open the Media and uploads center.'),
        step('Choose your files and add a note saying what they are for.'),
        step('Select Upload files.'),
      ],
      note: 'This sends the files to Fee The Developer. It does not put them on your site.',
      place: place('upload-files', 'uploads'),
      match: { upload: 5, file: 3, send: 2, picture: 2, tostudio: 2 },
    },
    {
      id: 'download',
      title: 'Find and download your files',
      steps: [
        step(
          'Open Shared Files. It lists what you sent and what Fee The Developer sent you.',
        ),
        step('Select Download beside the file.'),
      ],
      note: 'A download link stops working after 30 minutes. Refresh the page for a new one.',
      place: place('files', 'Shared Files'),
      match: { download: 6, file: 3, find: 2 },
    },
    {
      id: 'book',
      title: 'Book a call',
      steps: [
        step('Open the booking calendar on this dashboard.'),
        step('Pick a day and a time, then confirm.'),
      ],
      place: place('book-time', 'the booking calendar'),
      match: { book: 5, call: 4, meeting: 2, schedule: 2 },
    },
    context.tasks !== null && {
      id: 'todo',
      title: 'Work through your to-do list',
      steps: [
        step(
          'Open Connections. What is still to do is at the top, each with its steps under How to do this.',
        ),
        step('Select Open to go to the app, and do what the steps say.'),
        MARK_DONE,
      ],
      note: 'Marked one by mistake? Open Done and select Not done yet.',
      place: place('connections', 'Connections'),
      match: { todo: 5, task: 5, next: 3, start: 3 },
    },
    ...workspaceGuides(),
    {
      id: 'gw-password',
      title: 'Reset your Google password',
      steps: [
        step(
          'Follow Google’s ',
          {
            text: 'account recovery',
            href: 'https://accounts.google.com/signin/recovery',
          },
          ' with your business address.',
        ),
        step(
          `If Google will not let you, write to your Google Workspace administrator, ${WORKSPACE_ADMIN}, or send Fee The Developer a message.`,
        ),
      ],
      note: 'Never send anyone your password, Fee The Developer included.',
      match: { password: 5, forgot: 3, google: 2, email: 1, workspace: 2 },
    },
    {
      id: 'gw-phone',
      title: 'Get your business email on your iPhone',
      steps: [
        step('Open the Gmail app.'),
        step('Tap your picture at the top right, then Add another account.'),
        step('Tap Google and sign in with your business address.'),
      ],
      note: 'These steps are Google’s for iPhone and iPad. Android may look different.',
      match: { phone: 5, email: 2, gmail: 2 },
    },
    {
      id: 'gw-2sv',
      title: 'Turn on 2-Step Verification for Google',
      steps: [
        step(
          'Open ',
          {
            text: 'your Google Account',
            href: 'https://myaccount.google.com/',
          },
          ' with your business address.',
        ),
        step('Select Security & sign-in.'),
        step(
          'Under How you sign in to Google, turn on 2-Step Verification and follow the steps.',
        ),
      ],
      note: 'If it is not offered for your account, send Fee The Developer a message.',
      match: { twostep: 7, security: 4, google: 1 },
    },
    {
      id: 'social',
      title: 'Your social media and business profiles',
      steps: context.links
        ? [
            step(
              'Open Links. Your website and the profiles added so far are there.',
            ),
            step('Select one to open it, and sign in on that site.'),
            step(
              'To add one that is missing, send Fee The Developer its web address.',
            ),
          ]
        : [
            step(
              'Send Fee The Developer the web address of each profile you want on this dashboard.',
            ),
          ],
      note: 'You post on each site itself, not from this dashboard.',
      place: context.links ? place('links', 'Links') : undefined,
      match: { social: 6, post: 4, profile: 3 },
    },
    context.links && {
      id: 'links',
      title: 'Open your website and links',
      steps: [
        step('Open Links and select the one you want. It opens in a new tab.'),
        step('To add or change a link, send Fee The Developer a message.'),
      ],
      place: place('links', 'Links'),
      match: { link: 4, open: 2, site: 1 },
    },
    change && {
      id: 'analytics',
      title: 'See how many people visit your site',
      steps: [
        step(
          'Open Analytics. Once it is connected, it shows visits, page views and top pages for the last 30 days.',
        ),
      ],
      place: place('analytics', 'Analytics'),
      match: { analytics: 6, find: 1, site: 1 },
    },
    {
      id: 'updates',
      title: 'Read the latest from Fee The Developer',
      steps: [
        step(
          'Open Updates from the Studio for progress notes and launch news.',
        ),
      ],
      place: place('updates', 'Updates'),
      match: { news: 5, latest: 3 },
    },
    {
      id: 'account',
      title: 'Your dashboard account',
      steps: [
        step('Select the round picture at the top right of this page.'),
        step(
          'Select Manage account for your profile and sign-in details, or Sign out.',
        ),
      ],
      note: 'This is your dashboard sign-in. Your Google account is separate.',
      match: { profile: 4, password: 4, dashboard: 2, account: 3, signout: 6 },
    },
    context.messages && {
      id: 'message',
      title: 'Message Fee The Developer',
      steps: [
        step('Open Messages and select Quick reply.'),
        step('Write your message and select Send. The reply shows there too.'),
      ],
      place: place('messages', 'Messages'),
      match: { message: 5, reply: 4, contact: 5, talk: 4 },
    },
    {
      id: 'help',
      title: 'What you can ask',
      steps: [
        step(
          'Ask how to do something on this dashboard: a task on your list, a file, a request, a call or a message.',
        ),
        step(
          'Ask about Google Workspace: email, calendar, shared drive, chat, tasks or your password.',
        ),
        ...(context.connectors.length > 0
          ? [step('Ask how to connect an AI app, by its name.')]
          : []),
        step('Anything without a guide can go to Fee The Developer.'),
      ],
      match: { help: 3 },
    },
  ];
  return list.filter((guide): guide is Matched => guide !== false);
}

const strip = ({ match: _match, ...guide }: Matched): Guide => guide;

/** Names of more than one word, read before the question is split up. */
const PHRASES: [RegExp, string][] = [
  [/\bchat ?gpt\b/g, 'chatgpt'],
  [/\bopen ?ai\b/g, 'chatgpt'],
  [/\bmeta ai\b/g, 'muse'],
  [/\b(gronk|groc|grock)\b/g, 'grok'],
  [/\bgoogle chat\b/g, 'gchat'],
  [/\bgoogle (tasks?|to ?dos?)\b/g, 'gtasks'],
  [/\b(shared|google) drives?\b/g, 'drive'],
  [/\bto do(s|es)?\b/g, 'todo'],
  [/\b(log|sign|logging|signing) ?(in|on)(to)?\b/g, 'signin'],
  [/\b(log|sign) ?(me )?out\b/g, 'signout'],
  [/\bwhat (can|do) (you|this) do\b/g, 'help'],
  [/\b(get|go) to my (web ?)?site\b/g, 'link'],
  [/\bto (you|fee)\b/g, 'tostudio'],
  [/\b(two|2) ?(step|factor)( verification| authentication)?\b/g, 'twostep'],
  [/\b(phone|telephone|contact) number\b/g, 'number'],
  [/\bset ?up\b/g, 'setup'],
  [
    /\b(not|isnt|doesnt|dont|wont|cant|stopped) (work(ing)?|load(ing)?|open(ing)?|connect(ing)?)\b/g,
    'broken',
  ],
  [/\bhow (much|many) (people|visits|visitors)\b/g, 'analytics'],
  [/\bapi keys?\b/g, 'secret'],
  [/\bhow much (does|would|will|is) (it|this|that|a|an|the)\b/g, 'price'],
  [/\b(go|goes|going) live\b/g, 'publish'],
  [/\b(put|change|switch) (it )?back\b/g, 'undo'],
];

/** Other words for the same thing. Each line: the word used in `match`, then. */
const SYNONYMS = new Map(
  `account accounts
add adding insert
ai assistant bot chatbot
analytics visitors visits traffic views stats statistics
app apps application
backend server code hosting
balance
book booking appointment appointments
broken bug error errors failing fails issue problem trouble
calendar
call calls consult consultation
cancel cancellation cancelled canceling quit terminate
change changes changing edit editing modify replace replacing swap switch redo fix
checkout cart
color colors colour colours palette shade blue red green black white gold pink purple orange yellow
connect connecting connection connections integrate
connector connectors mcp plugin
contact reach
contract agreement legal
deploy
developer fee
discard
dns domain
domain domains nameserver
done finished
down offline crashed
download downloading
draft drafts
drive drives
due
email emails mail inbox
event events
feature features functionality sell selling translate translation language
file files document documents pdf
form forms
find where see show locate view
folder folders
forgot forgotten lost
health wellness
help guide instructions
instagram
invite invites invitation invitations
invoice invoices receipt receipts bill
link links url
meeting meetings
merge
message messages messaging
news updates announcements
owe owed owing remaining
page pages
password passwords passcode
payment payments pay paying paid installment
phone iphone ipad mobile cell android
picture pictures photo photos image images logo logos banner pic pics
plan plans membership
product products item items
post posts posting
price prices pricing cost costs quote
profile profiles
publish publishing
rebuild redesign reconstruction reconstruct
refund refunds
reply replies respond
request requests
schedule scheduling
secret secrets env credentials token
security secure
send sending share sharing give
site website websites sites webpage homepage
slow
social instagram insta ig facebook fb tiktok youtube linkedin threads pinterest yelp socials
space spaces
staff employee employees user users teammate coworker
start begin
status progress
subscription subscriptions lifetime
talk speak person human
task tasks
theme themes
todo todos checklist
track tracking
undo revert restore
update updating
upload uploading uploads
words word text wording copy hours headline sentence menu address
workspace`
    .split('\n')
    .flatMap((line) => {
      const [word, ...others] = line.split(' ');
      return [word, ...others].map((other) => [other, word] as const);
    }),
);
// "domain" and "dns" are one thing; so is every social site.
SYNONYMS.set('dns', 'domain');
SYNONYMS.set('instagram', 'social');

/** Whether two words differ by one letter added, dropped, changed or swapped. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA[0] === restB[1] &&
      restA[1] === restB[0] &&
      restA.slice(2) === restB.slice(2))
  );
}

/** The words of a question the guides know, each once. */
function wordsOf(question: string, known: ReadonlySet<string>): Set<string> {
  let text = question
    .slice(0, ASSISTANT_LIMITS.question)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/['’\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ');
  for (const [phrase, word] of PHRASES) text = text.replace(phrase, word);
  const dictionary = [...new Set([...SYNONYMS.keys(), ...known])].filter(
    (word) => word.length >= 6,
  );
  const found = new Set<string>();
  for (const raw of text.split(' ')) {
    if (!raw) continue;
    let word = SYNONYMS.get(raw) ?? raw;
    if (!known.has(word) && raw.length >= 6) {
      // A small slip: "calender", "pasword". Same first letter only.
      const meant = dictionary.find(
        (candidate) => candidate[0] === raw[0] && nearly(raw, candidate),
      );
      if (meant) word = SYNONYMS.get(meant) ?? meant;
    }
    if (known.has(word)) found.add(word);
  }
  return found;
}

export type Answer = {
  /** Null when no guide fits: the question goes to Fee The Developer. */
  guide: Guide | null;
  /** Other guides it may have meant. */
  related: Guide[];
};

const ENOUGH = 3;

/** Picks the guide that fits a typed question best. */
export function answer(question: string, context: AssistantContext): Answer {
  const guides = matchedGuides(context);
  const known = new Set(guides.flatMap((guide) => Object.keys(guide.match)));
  const words = wordsOf(question, known);
  const scored = guides
    .map((guide) => ({
      guide,
      score: [...words].reduce(
        (sum, word) => sum + (guide.match[word] ?? 0),
        0,
      ),
    }))
    .filter((item) => item.score >= ENOUGH)
    .sort((a, b) => b.score - a.score);
  const [best, ...rest] = scored;
  if (!best) return { guide: null, related: [] };
  return {
    guide: strip(best.guide),
    related: rest
      .filter((item) => item.score >= best.score / 2)
      .slice(0, 2)
      .map((item) => strip(item.guide)),
  };
}

export function guideById(id: string, context: AssistantContext): Guide | null {
  const found = matchedGuides(context).find((guide) => guide.id === id);
  return found ? strip(found) : null;
}

/** The steps for one task on the client's list. */
export function taskGuide(
  task: Pick<TaskItem, 'preset' | 'title' | 'details' | 'link'>,
): Guide {
  const ready = workspaceGuides().find((guide) => guide.id === task.preset);
  if (ready) {
    return { ...strip(ready), steps: [...ready.steps, MARK_DONE] };
  }
  return {
    id: 'task',
    title: task.title,
    steps: [
      ...(task.details ? [step(task.details)] : []),
      task.link
        ? step(
            'Open ',
            { text: 'the page for this task', href: task.link },
            ' and do what the task asks.',
          )
        : step('Do what the task asks.'),
      MARK_DONE,
    ],
    note: 'Not sure what it means? Send Fee The Developer a message.',
  };
}

export type NextItem = { id: string; title: string; guide: Guide };

/** What to do next, most pressing first. */
export function nextUp(context: AssistantContext): NextItem[] {
  const pick = (id: string, title: string): NextItem[] => {
    const guide = guideById(id, context);
    return guide ? [{ id, title, guide }] : [];
  };
  return [
    ...(context.siteAnswered === false
      ? pick('site-trouble', 'Your site did not answer when this page loaded')
      : []),
    ...(context.unread > 0
      ? pick(
          'message',
          context.unread === 1
            ? 'Read your new message'
            : `Read your ${context.unread} new messages`,
        )
      : []),
    ...(context.siteEditor?.draft === 'open'
      ? pick('editor-publish', 'Finish the draft in your Site editor')
      : []),
    ...(context.tasks ?? [])
      .filter((task) => !task.doneAt)
      .map((task) => ({
        id: task.id,
        title: task.title,
        guide: taskGuide(task),
      })),
  ].slice(0, ASSISTANT_LIMITS.next);
}

/** Questions to start from, that this dashboard has guides for. */
export function suggestions(context: AssistantContext): string[] {
  const labels: Record<string, string> = {
    claude: 'Claude',
    chatgpt: 'ChatGPT',
    gemini: 'Gemini',
    grok: 'Grok',
    muse: 'Muse',
  };
  const editing = context.siteEditor?.ready;
  return [
    ...(context.connectors.length > 0
      ? context.apps
          .filter((app) => labels[app])
          .slice(0, 2)
          .map((app) => `How do I connect ${labels[app]}?`)
      : []),
    ...(editing ? ['How do I change a color on my site?'] : []),
    ...(!editing && context.hasProject
      ? ['How do I change something on my site?']
      : []),
    ...(context.payments ? ['When is my next payment?'] : []),
  ].slice(0, 4);
}
