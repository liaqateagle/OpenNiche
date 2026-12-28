// Builds the website into site-dist/. The home page is site/index.html. The other
// pages and the questions come from the documents, so each text exists only once.
//   npm run site              build it
//   npm run site -- publish   build it and push it to the gh-pages branch
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Marked } from 'marked'

const out = 'site-dist'
const repo = 'https://github.com/liaqateagle/OpenNiche'
const home = 'https://liaqateagle.github.io/OpenNiche/'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const values = {
  repo,
  version,
  size: '5 MB',
  download: `${repo}/releases/download/v${version}/OpenNiche_${version}_x64-setup.exe`,
}

const pages = [
  {
    file: 'how-to-use',
    source: 'docs/guides/how-to-use.md',
    menu: 'Full guide',
    title: 'How to use OpenNiche: the full guide with pictures',
    about:
      'Every page of OpenNiche explained with pictures: find a YouTube niche, pick a video idea, and write the title, plan and script.',
  },
  {
    file: 'first-research',
    source: 'docs/guides/first-research.md',
    menu: 'Quick start',
    title: 'From nothing to your first YouTube script',
    about: 'The short version: go from an interest to a niche, an idea and a first script.',
  },
  {
    file: 'youtube-key',
    source: 'docs/guides/youtube-key.md',
    menu: 'YouTube key',
    title: 'How to get a free YouTube API key',
    about:
      'Get a free YouTube Data API v3 key in about 5 minutes, keep it safe, and see how the daily limit is used.',
  },
  {
    file: 'ai-providers',
    source: 'docs/guides/ai-providers.md',
    menu: 'Choose an AI',
    title: 'Choose an AI for YouTube research: free and paid',
    about:
      'Compare Groq, Gemini, DeepSeek, OpenRouter, Claude, OpenAI and Ollama for YouTube niche research with OpenNiche.',
  },
  {
    file: 'problems',
    source: 'docs/guides/problems.md',
    menu: 'Problems',
    title: 'When something goes wrong in OpenNiche',
    about:
      'What messages about keys, limits, the AI and the Windows installer mean, and what to do.',
  },
  {
    file: 'privacy',
    source: 'PRIVACY.md',
    menu: 'Privacy',
    title: 'OpenNiche privacy',
    about: 'What OpenNiche stores on your computer, what leaves it, and how to delete everything.',
  },
]

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const plain = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
// The same names that GitHub gives to headings, so links work in both places.
const slug = (html) =>
  plain(html)
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replace(/ /g, '-')

/** Turns a link in a document into a link on the website. */
function address(href, source) {
  if (/^(https?:|#)/.test(href)) return href
  const [path, hash] = new URL(href, `https://x/${source}`).pathname
    .slice(1)
    .concat('#', href.split('#')[1] ?? '')
    .split('#')
  const anchor = hash && `#${hash}`
  if (path.startsWith('docs/images/')) return path.slice('docs/'.length)
  const page = pages.find((item) => item.source === path)
  if (page) return `${page.file}.html${anchor}`
  if (path === 'README.md') return 'index.html#install'
  return `${repo}/blob/main/${path}${anchor}`
}

function toHtml(markdown, source) {
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens)
        return `<h${depth} id="${slug(html)}">${html}</h${depth}>\n`
      },
      link({ href, tokens }) {
        return `<a href="${escape(address(href, source))}">${this.parser.parseInline(tokens)}</a>`
      },
      image({ href, text }) {
        const src = escape(address(href, source))
        return `<img src="${src}" alt="${escape(text)}" width="1280" height="860" loading="lazy" />`
      },
    },
  })
  return marked
    .parse(markdown)
    .replace(/<pre>/g, '<pre tabindex="0">')
    .replace(/<table>/g, '<div class="scroll"><table>')
    .replace(/<\/table>/g, '</table></div>')
}

const fill = (html) =>
  html.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`No value for ${name}`)
    return values[name]
  })

function layout({ file, title, about, body, data }) {
  const url = file === 'index' ? home : `${home}${file}.html`
  const link = (to, text) =>
    `<a href="${to}"${to === `${file}.html` ? ' aria-current="page"' : ''}>${text}</a>`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escape(title)}</title>
<meta name="description" content="${escape(about)}" />
<meta name="google-site-verification" content="bYhWcV_1CxJjEK05kvDzS5bNq8mzMl6MxPdq6jWx76k" />
<link rel="canonical" href="${url}" />
<link rel="icon" href="icon.svg" type="image/svg+xml" />
<link rel="preload" href="fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="style.css" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="OpenNiche" />
<meta property="og:title" content="${escape(title)}" />
<meta property="og:description" content="${escape(about)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${home}images/home.png" />
<meta name="twitter:card" content="summary_large_image" />
${(data ?? []).map((item) => `<script type="application/ld+json">${JSON.stringify(item).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="top"><div class="wrap">
<a class="brand" href="index.html"><img src="icon.svg" alt="" width="32" height="32" />OpenNiche</a>
<nav aria-label="Main menu">
${link('how-to-use.html', 'Guide')}
${link('youtube-key.html', 'YouTube key')}
${link('ai-providers.html', 'Choose an AI')}
${link('problems.html', 'Problems')}
<a href="${repo}">GitHub</a>
</nav>
</div></header>
<main id="content">
${body}
</main>
<footer><div class="wrap">
<nav aria-label="More pages">
${pages.map((page) => link(`${page.file}.html`, page.menu)).join('\n')}
<a href="${repo}/releases">All versions</a>
<a href="${repo}/issues">Report a problem</a>
<a href="${repo}/blob/main/TERMS.md">Terms</a>
</nav>
<p>OpenNiche is free software under the GPL-3.0 license. It is an independent project. It is not made, approved or sponsored by YouTube or Google.</p>
</div></footer>
</body>
</html>
`
}

rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}/fonts`, { recursive: true })
cpSync('docs/images', `${out}/images`, { recursive: true })
copyFileSync('site/style.css', `${out}/style.css`)
copyFileSync('public/icon.svg', `${out}/icon.svg`)
for (const [name, file] of [
  ['bricolage', 'bricolage-grotesque'],
  ['figtree', 'figtree'],
]) {
  const folder = `node_modules/@fontsource-variable/${file}`
  copyFileSync(`${folder}/files/${file}-latin-wght-normal.woff2`, `${out}/fonts/${name}.woff2`)
  copyFileSync(`${folder}/LICENSE`, `${out}/fonts/${name}-LICENSE.txt`)
}

const questions = readFileSync('README.md', 'utf8')
  .split('## Common questions\n')[1]
  .split('\n## ')[0]
  .split('\n### ')
  .slice(1)
  .map((part) => {
    const [question, ...answer] = part.split('\n')
    return { question, answer: toHtml(answer.join('\n').trim(), 'README.md') }
  })
values.faq = questions
  .map(({ question, answer }) => `<details><summary>${question}</summary>${answer}</details>`)
  .join('\n')

const about =
  'Free, open source desktop app to find a YouTube niche, get video ideas from real videos, and write the plan and script for your next video.'
writeFileSync(
  `${out}/index.html`,
  layout({
    file: 'index',
    title: 'OpenNiche: free YouTube niche finder and video idea tool',
    about,
    body: fill(readFileSync('site/index.html', 'utf8')),
    data: [
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'OpenNiche',
        description: about,
        url: home,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Windows, macOS, Linux',
        softwareVersion: version,
        downloadUrl: values.download,
        license: 'https://www.gnu.org/licenses/gpl-3.0.html',
        screenshot: `${home}images/home.png`,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: questions.map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: plain(answer).trim() },
        })),
      },
    ],
  }),
)

for (const page of pages) {
  const menu = pages
    .map(
      ({ file, menu }) =>
        `<a href="${file}.html"${file === page.file ? ' aria-current="page"' : ''}>${menu}</a>`,
    )
    .join('\n')
  const body = `<div class="wrap guide">
<aside><nav aria-label="Guides">${menu}</nav></aside>
<article>${toHtml(readFileSync(page.source, 'utf8'), page.source)}</article>
</div>`
  writeFileSync(`${out}/${page.file}.html`, layout({ ...page, body }))
}

const addresses = [home, ...pages.map((page) => `${home}${page.file}.html`)]
writeFileSync(
  `${out}/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.map((url) => `<url><loc>${url}</loc></url>`).join('\n')}\n</urlset>\n`,
)
writeFileSync(`${out}/.nojekyll`, '')
process.stdout.write(`Built ${addresses.length} pages in ${out}/\n`)

if (process.argv[2] === 'publish') {
  const git = (...args) => execFileSync('git', args, { cwd: out, stdio: 'inherit' })
  const setting = (name) => execFileSync('git', ['config', name], { encoding: 'utf8' }).trim()
  const author = [setting('user.name'), setting('user.email')]
  // The branch holds only built files, so it always has a single commit.
  git('init', '-q', '-b', 'gh-pages')
  git('add', '-A')
  git(
    '-c',
    `user.name=${author[0]}`,
    '-c',
    `user.email=${author[1]}`,
    'commit',
    '-qm',
    `Website ${version}`,
  )
  git('push', '-qf', `${repo}.git`, 'gh-pages')
}
