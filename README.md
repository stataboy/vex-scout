# VEX Scout

Rankings, skills, matches and team profiles for the 2026-27 VEX V5 Robotics Competition season.
An independent scouting site, not run by VEX Robotics.

## How it works

GitHub runs `.github/workflows/update.yml` about twice an hour. It downloads new results from VEX Events,
works out the rankings and publishes the `site` folder with GitHub Pages.

## Setup

1. **Settings > Pages**: set Source to **GitHub Actions**.
2. **Settings > Secrets and variables > Actions > New repository secret**: name it `VEX_API_KEY` and paste your key.
   Never put the key in a file here.
3. **Actions > Update and publish site > Run workflow**. The first full download can take around 40 minutes.

The ranking formula is in `lib/formula.js`. The page keeps its own copy of the weights near the top of the script in `site/index.html`.
GitHub pauses scheduled runs after 60 days without a change to the repository. Turn it back on from the Actions tab.

## Match videos

VEX's results have no videos. Events often put a YouTube livestream on their VEX Events page (the Webcast tab), and one livestream covers every match of its day and division. Add those links to `lib/streams.json`; `lib/videos.js` explains the format.

Optional: a repository secret named `YOUTUBE_API_KEY` (a free YouTube Data API key) lets the site look up when each livestream began, so matches start at the right moment. Without it, visitors can line a stream up by hand. Matches without a known video show no video button at all.
