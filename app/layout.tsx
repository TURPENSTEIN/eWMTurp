import type { Metadata } from 'next';
import './globals.css';

const BASE_PATH = '/ewmtdemo';

const VANILLA_STYLESHEETS = [
  '01-base.css',
  '02-controls.css',
  '03-game-stage.css',
  '04-scene-3d.css',
  '05-scene-3d-compact.css',
  '06-grid-2d.css',
  '07-grid-visibility.css',
  '08-grid-sizing.css',
  '09-theme.css',
  '10-ux-refresh.css',
];

export const metadata: Metadata = {
  title: 'ATTENTIONAL SHIELD // eWMT',
  description:
    'Emotional Working Memory Training (eWMT) — Dual, Tri, and Quad N-Back cognitive training with affective stimuli and background audio distractors.',
  openGraph: {
    title: 'ATTENTIONAL SHIELD // eWMT',
    description:
      'Emotional Working Memory Training (eWMT) — Dual, Tri, and Quad N-Back cognitive training with affective stimuli and background audio distractors.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ATTENTIONAL SHIELD // eWMT',
    description:
      'Emotional Working Memory Training (eWMT) — Dual, Tri, and Quad N-Back cognitive training with affective stimuli and background audio distractors.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        {VANILLA_STYLESHEETS.map((file) => (
          <link key={file} rel="stylesheet" href={`${BASE_PATH}/css/${file}`} />
        ))}
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
