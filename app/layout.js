import './globals.css';

export const metadata = {
  icons: { icon: '/favicon.svg' },
  title: 'TraceReq | Requirements with receipts',
  description:
    'AI drafts user stories from stakeholder notes. Code verifies every item against the source. A person approves what ships. A portfolio project by Maryan Ali.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
