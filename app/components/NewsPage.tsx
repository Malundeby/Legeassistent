"use client";

import PickedNews from "./PickedNews";
import "./HealthWidgets.css";

/** Nyheter tab: only news the admin has approved in /admin/nyheter. */
export default function NewsPage() {
  return (
    <div className="hw nf-page">
      <div className="hw-bar">
        <div>
          <h2>Nyheter</h2>
          <p>Nyheter valgt ut for fastleger fra norske kilder, tidsskrifter og legemiddelmyndigheter.</p>
        </div>
      </div>
      <PickedNews />
    </div>
  );
}
