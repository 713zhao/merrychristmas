import { SITE_NAME } from '../site'
import { SiteNav } from '../components/SiteNav'
import { CONTACT_EMAIL, Credit, DESIGNER } from '../components/Credit'

const UPDATED = '28 December 2026'

/** Privacy policy and support page (linked from the App Store listing as /privacy and /support). */
export function PrivacyPage({ section }: { section: 'privacy' | 'support' }) {
  const mail = (subject: string) => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`
  const H = ({ children, id }: { children: React.ReactNode; id?: string }) => (
    <h2 id={id} className="mt-8 scroll-mt-6 font-display text-3xl text-gold-300">{children}</h2>
  )
  return (
    <div className="relative">
      <SiteNav current="about" />
      <main className="relative z-10 mx-auto max-w-3xl space-y-3 px-4 pb-16 text-white/85 [&_li]:ml-5 [&_li]:list-disc [&_a]:underline">
        {section === 'support' ? (
          <>
            <h1 className="font-display text-5xl text-snow">Support</h1>
            <p>Questions, ideas or something not working? Email <a href={mail(`${SITE_NAME} support`)}>{CONTACT_EMAIL}</a> and we’ll get back to you, usually within two days.</p>
            <H>Quick answers</H>
            <ul className="space-y-2">
              <li><strong>Camera or microphone doesn’t start:</strong> allow access when asked. On iPhone go to Settings → {SITE_NAME} (app) or Settings → Safari → Camera / Microphone (website).</li>
              <li><strong>Saving a card or video:</strong> tap Save or Share, then choose “Save Image”, “Save Video” or “Save to Files”.</li>
              <li><strong>AI button says the limit is reached:</strong> AI portraits and scenes are free with a daily limit (10 per person per day). Try again tomorrow; all the other effects keep working.</li>
              <li><strong>The festival is wrong:</strong> tap any festival chip under the title to switch.</li>
            </ul>
            <p className="pt-2">Read how photos are handled in our <a href="/privacy">privacy policy</a>.</p>
          </>
        ) : (
          <>
            <h1 className="font-display text-5xl text-snow">Privacy policy</h1>
            <p className="text-sm text-white/60">Last updated {UPDATED}</p>
            <p>{SITE_NAME} (the website giftcreator.pages.dev and the {SITE_NAME} iPhone app) is made by {DESIGNER}. It is built so your photos stay on your device. There are no accounts, no ads and no tracking.</p>

            <H>Photos, videos and voice</H>
            <p>Your camera, photos, videos and voice recordings are processed <strong>on your device</strong>: background removal, face props, filters, music and the finished card or video are all made locally. They are not uploaded, unless you choose an AI effect.</p>

            <H>AI effects (Google Gemini)</H>
            <p>When you tap an AI button (for example “Make me a 3D movie star” or “Transform with AI”) and agree to the prompt, a still image from your photo is sent to <strong>Google Gemini on Google Cloud Vertex AI</strong>, which makes the new picture and sends it straight back. For an AI background, only the text you type is sent. We do not keep these photos or pictures on our server. Google processes them under the Google Cloud terms and does not use them to train its models. You can use every other feature without AI.</p>

            <H>Usage counts</H>
            <p>To show the public <a href="/stats">live stats</a> and to share the daily AI limit fairly, the server counts events (visits, cards made, shares, AI uses) per day. A visitor is counted as a one-way, salted code that changes every day, made from a random number stored in your browser or app (or, without it, from your network address and browser type). We don’t store names, emails, photos, IP addresses or locations, and nothing is sold or shared with advertisers.</p>

            <H>Sharing</H>
            <p>When you share a card, the share sheet of your phone sends it to the app you pick (WhatsApp, Messages, Photos…). Cards can include a QR code linking to giftcreator.pages.dev.</p>

            <H>Children</H>
            <p>{SITE_NAME} is suitable for all ages and collects no personal information. Children should ask a parent before using AI effects, which upload a photo.</p>

            <H>Hosting</H>
            <p>The website and its server run on Cloudflare. Cloudflare may keep standard technical logs for security.</p>

            <H>Contact</H>
            <p>Questions or requests about your data: <a href={mail(`${SITE_NAME} privacy`)}>{CONTACT_EMAIL}</a>.</p>
          </>
        )}
      </main>
      <footer className="relative z-10 border-t border-white/10 py-6"><Credit /></footer>
    </div>
  )
}
