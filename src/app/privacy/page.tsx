import type { Metadata } from 'next';
import s from './privacy.module.css';

export const metadata: Metadata = { title: 'Privacy' };

export default function PrivacyPage() {
  return (
    <div className="page">
      <header>
        <h1>Your wardrobe is yours</h1>
        <p>Everworn has no database and no trackers. This is where things go.</p>
      </header>
      <div className={s.text}>
        <h2>On your device</h2>
        <p>
          Your pieces, photos, looks and trips are stored in your browser. Backgrounds are removed on your device, so
          photos aren’t uploaded for that.
        </p>
        <h2>Google Drive, if you connect it</h2>
        <p>
          Everworn keeps a copy in a hidden folder in your own Drive. The files don’t show up when you browse Drive,
          though they use its storage. Everworn can only see that folder, never the rest of your Drive. Your Google
          account ID, name, email address, picture link and sign-in are encrypted and kept in a cookie in your browser,
          which also remembers your name, email and picture to show them to you. The server uses them to get you back
          into Drive and doesn’t store them.
        </p>
        <h2>The weather, if you add a city</h2>
        <p>
          Your browser asks Open-Meteo for the forecast. It gets the city name you type, a rough location for that city
          and your IP address, but nothing about you or your clothes. The city stays in this browser until you change it
          or delete everything.
        </p>
        <h2>An AI assistant, if you add a key</h2>
        <p>
          You can connect Gemini, OpenRouter, Groq, OpenAI, Claude, Grok, Mistral or DeepSeek. Your keys stay in your
          browser, and each one is only sent to the company it belongs to. When you use an AI feature, the photo you’re
          adding or the names and tags of your pieces go straight from your browser to the one you chose, never through
          Everworn’s server.
        </p>
        <p>
          That company’s own terms then apply, and Settings links to them. On free plans, a company may use what you
          send to improve its products.
        </p>
        <h2>Claude or ChatGPT, if you connect one</h2>
        <p>
          The app you approve can read your wardrobe, including photos, and make changes. What it reads passes through
          Everworn’s server without being stored, and is then covered by that app’s own privacy terms.
        </p>
        <h2>Leaving</h2>
        <p>
          “Delete everything” in Settings erases this device and the hidden folder in your Drive for good. You can
          remove Everworn’s access at any time in your{' '}
          <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
            Google Account connections
          </a>
          .
        </p>
        <h2>Hosting</h2>
        <p>The site runs on Vercel, which keeps short-lived technical logs such as IP addresses to run its service.</p>
      </div>
    </div>
  );
}
