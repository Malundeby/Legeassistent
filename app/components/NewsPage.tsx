"use client";

import NewsFeed from "./NewsFeed";
import PickedNews from "./PickedNews";
import "./HealthWidgets.css";

/** Nyheter tab: the merged news list on its own page. */
export default function NewsPage() {
  return (
    <div className="hw nf-page">
      <div className="hw-bar">
        <div>
          <h2>Nyheter</h2>
          <p>Nytt fra norske kilder, tidsskrifter og legemiddelmyndigheter, samlet i én liste.</p>
        </div>
      </div>
      <PickedNews />
      <NewsFeed />
    </div>
  );
}
