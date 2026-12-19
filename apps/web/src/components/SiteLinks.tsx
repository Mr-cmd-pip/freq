import { Link } from 'react-router-dom';

/** Small row of links to the information pages; shown at the bottom of Home, Settings and every info page. */
export function SiteLinks() {
  return (
    <nav aria-label="About Freq" className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm text-dim">
      {([['/about', 'About'], ['/help', 'Help and FAQ'], ['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/feedback', 'Feedback'], ['/changelog', 'Changelog'], ['/credits', 'Credits']] as const).map(([to, l]) => <Link key={to} to={to} className="hover:text-ink">{l}</Link>)}
    </nav>
  );
}
