/**
 * How to add an MCP server (a connector) to each AI app. One copy of the
 * steps, shown in the Connections box, in "Your services" and by the
 * assistant.
 *
 * Every step and limit was read from the vendor's own help page on the date
 * beside it. These pages change: read the page again before changing a step.
 *   Claude   https://support.claude.com/en/articles/11175166 (2026-12-27)
 *   ChatGPT  https://help.openai.com/en/articles/12584461 (2026-12-27). The
 *            names of the authentication choices are from
 *            https://developers.openai.com/api/docs/guides/developer-mode
 *            (2026-12-21); the help page does not name them.
 *   Gemini   https://support.google.com/gemini/answer/17209137 (2026-12-27)
 *   Grok     https://docs.grok.com/grok/connectors (2026-12-27)
 *   Muse     The exception. Meta's help page,
 *            https://www.meta.com/help/superintelligence/1687253048996149/,
 *            could not be opened by a tool on 2026-12-27. The steps here are
 *            what three independent guides agree on: ask Muse in a chat to
 *            add a custom connector, and give it the name, the address and
 *            the sign-in method. They were NOT checked in the Muse app. Try
 *            them there, and change them if Muse differs.
 *
 * Pure. Keep this file free of runtime imports: scripts/portal-assistant.test.mjs
 * loads it in Node.
 */
import type { AiAppId } from '@/lib/portal/site-editor';

export type StepPart = string | { text: string; href: string };
export type Step = {
  parts: StepPart[];
  /** Text the client copies, shown under the step with a copy button. */
  copy?: { what: string; text: string; about: string };
};

/** A step in plain words, with links where they are needed. */
export const step = (...parts: StepPart[]): Step => ({ parts });

export type ConnectorFacts = { name: string; address: string; signIn: boolean };

export type AppGuide = {
  id: AiAppId;
  label: string;
  note: string;
  steps: Step[];
};

/** The steps for one connector in every AI app, in the usual order. */
export function appGuides({
  name,
  address,
  signIn,
}: ConnectorFacts): AppGuide[] {
  return [
    {
      id: 'claude',
      label: 'Claude',
      note: 'Free Claude accounts can add one custom connector. On Team and Enterprise, an owner adds it first.',
      steps: [
        step(
          'Open ',
          {
            text: 'Connectors',
            href: 'https://claude.ai/customize/connectors',
          },
          '.',
        ),
        step('Select Add, then Add custom connector.'),
        step('Paste the address and select Continue.'),
        step(
          signIn
            ? 'Keep the sign-in method Claude finds, select Add, then sign in when asked.'
            : 'Under Sign-in method choose No sign-in, then select Add.',
        ),
        step(
          'In a chat, select the plus button, then Connectors, and turn it on.',
        ),
      ],
    },
    {
      id: 'chatgpt',
      label: 'ChatGPT',
      note: 'OpenAI lists this for Business, Enterprise and Edu plans, on the web only. A workspace admin may need to add it.',
      steps: [
        step(
          'On the web, open ',
          { text: 'Plugins', href: 'https://chatgpt.com/plugins' },
          '.',
        ),
        step('Select the plus button, then Add custom MCP server.'),
        step('Enter a name and paste the address under Connection.'),
        step(
          `For authentication choose ${signIn ? 'OAuth' : 'No authentication'}. Read the risk warning, check I understand and want to continue, then select Create as a plugin.`,
        ),
        step('Install the new plugin, start a chat, then type @ and pick it.'),
      ],
    },
    {
      id: 'gemini',
      label: 'Gemini',
      note: 'Google lists this for personal Google accounts only: 18 or over, in the US, in English, with History on. It does not work with a work or school account, so not with a Google Workspace address.',
      steps: [
        step(
          'On a computer, open ',
          { text: 'gemini.google.com', href: 'https://gemini.google.com' },
          '.',
        ),
        step(
          'At the bottom, select Settings, then Connected Apps. If Connected Apps is not there, select Personal Intelligence first.',
        ),
        step(
          'Under Custom apps, use the Add a custom app link to get started field, or select Add a custom app.',
        ),
        step(
          `Paste the address, select Next, then follow the steps on screen${signIn ? ' and sign in when asked' : ''}.`,
        ),
        step('In a chat, type @ and pick the app.'),
      ],
    },
    {
      id: 'grok',
      label: 'Grok',
      note: 'Grok lists connectors for all Grok users. On Grok Business and Enterprise, a team admin sets a connector up first.',
      steps: [
        step(
          'Open ',
          {
            text: 'grok.com/connectors',
            href: 'https://grok.com/connectors',
          },
          '.',
        ),
        step('Select New Connector, then Custom.'),
        step(`Paste the address${signIn ? ' and sign in when asked' : ''}.`),
      ],
    },
    {
      id: 'muse',
      label: 'Muse',
      note: 'We have not been able to check these steps in Muse itself. If Muse asks for something they do not cover, send Fee The Developer a message.',
      steps: [
        step('Open Muse and start a new chat.'),
        {
          parts: ['Send Muse this message:'],
          copy: {
            what: 'Message',
            about: `for Muse, for ${name}`,
            text: [
              'Create a custom connector for a remote MCP server, then connect to it.',
              `Name: ${name}`,
              'Transport: streamable HTTP',
              `URL: ${address}`,
              `Sign-in: ${signIn ? 'OAuth' : 'none'}`,
            ].join('\n'),
          },
        },
        step(
          signIn
            ? 'When Muse shows the sign-in, sign in with your own account and approve.'
            : 'Approve the connector when Muse asks.',
        ),
        step(`Ask Muse to use ${name}, to check it works.`),
      ],
    },
  ];
}
