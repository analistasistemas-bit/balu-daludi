// The app behind a connection, by the name people know it by, for "Needs a key (Notion)" on the Connections tab. The
// connection's own name says it first, then the key it asks for (NOTION_TOKEN). null: not one we know.
const APPS = ['Airtable', 'Asana', 'Atlassian', 'Brave Search', 'Canva', 'ClickUp', 'Cloudflare', 'Composio', 'Confluence', 'Discord', 'Dropbox', 'Figma', 'Firecrawl', 'GitHub', 'GitLab', 'Gmail',
  'Google Calendar', 'Google Docs', 'Google Drive', 'Google Maps', 'Google Sheets', 'HubSpot', 'Jira', 'Linear', 'Mailchimp', 'Miro', 'Monday', 'Notion', 'Obsidian', 'Outlook', 'PayPal', 'Perplexity', 'Pipedrive',
  'Salesforce', 'Sentry', 'Shopify', 'Slack', 'Spotify', 'Stripe', 'Supabase', 'Tavily', 'Telegram', 'Todoist', 'Trello', 'Twilio', 'Vercel', 'WhatsApp', 'WordPress', 'YouTube', 'Zapier', 'Zendesk', 'Zoom']
  .map((app) => [app, new RegExp(`(?<![a-z0-9])${app.toLowerCase().replace(' ', '[ _-]?')}(?![a-z0-9])`)]);
const find = (s) => { const t = String(s ?? '').toLowerCase(); return APPS.find(([, re]) => re.test(t))?.[0] ?? null; };
export const connectionApp = ({ name, key }) => find(name) ?? find(key);
