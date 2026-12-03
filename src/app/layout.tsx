import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { ModalProvider } from '@/context/ModalContext';
import { ThemeProvider } from '@/context/ThemeContext';

export const metadata: Metadata = {
  title: 'AI Quant India | Institutional Equity & F&O Algo Terminal',
  description: '10-Agent Collaborative AI Trading Terminal & SaaS Engine for NSE & BSE Equity, Futures, and Options',
};

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('myalgo_theme');
    var root = document.documentElement;
    if (t === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="bg-[#020305] text-zinc-100 min-h-screen antialiased transition-colors duration-200 bg-terminal-grid">
        <ThemeProvider>
          <ModalProvider>
            <AppShell>
              {children}
            </AppShell>
          </ModalProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
