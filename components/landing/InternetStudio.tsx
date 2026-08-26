'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

const internetLooks = [
  {
    name: 'Cobalt movement jacket',
    category: 'Torso',
    source: 'Pinterest',
    photo: '/editorial/cobalt-jacket-editorial.png',
    cutout: '/demo/top-jacket-blue.svg',
    alt: 'South Asian woman moving in a sculptural cobalt-blue jacket',
    objectPosition: '50% 46%',
  },
  {
    name: 'Vector blue frames',
    category: 'Eyes',
    source: 'Google',
    photo: '/editorial/cobalt-eyewear-editorial.png',
    cutout: '/demo/eyewear-clear.svg',
    alt: 'South Asian man wearing geometric cobalt-blue glasses',
    objectPosition: '50% 42%',
  },
  {
    name: 'Chrome study 05',
    category: 'Hands',
    source: 'Pinterest',
    photo: '/editorial/cobalt-nails-editorial.png',
    cutout: '/demo/nail-blue.svg',
    alt: 'Close view of a cobalt-blue chrome manicure',
    objectPosition: '50% 50%',
  },
  {
    name: 'Asymmetric soft cap',
    category: 'Head',
    source: 'Zara',
    photo: '/editorial/cobalt-headwear-editorial.png',
    cutout: '/demo/head-cap.svg',
    alt: 'South Asian woman wearing an asymmetric electric-blue cap',
    objectPosition: '50% 34%',
  },
] as const;

export function InternetStudio() {
  const [activeIndex, setActiveIndex] = useState(0);
  const look = internetLooks[activeIndex];

  const cycle = (direction: -1 | 1) => {
    setActiveIndex((current) => (current + direction + internetLooks.length) % internetLooks.length);
  };

  return (
    <section className="studio-section" id="studio">
      <div className="container">
        <div className="section-kicker section-kicker--light"><span>03</span><span>THE INTERNET FITTING ROOM</span></div>
        <div className="studio-heading">
          <h2>One body.<br /><span>Every tab.</span></h2>
          <p>Keep discovery open. Choose a piece from anywhere and wearIRL moves it into a persistent, private motion mirror.</p>
        </div>

        <div className="internet-studio-layout">
          <div className="discovery-browser" aria-label="Fashion discovery feed">
            <div className="discovery-browser-bar">
              <span>OPEN TABS / 04</span>
              <span>GOOGLE · PINTEREST · ZARA</span>
            </div>
            <div className="discovery-browser-title">
              <div>
                <span>DISCOVERY FEED</span>
                <strong>Things worth trying</strong>
              </div>
              <span>SELECT A FIND</span>
            </div>
            <div className="discovery-masonry" role="list" aria-label="Internet finds">
              {internetLooks.map((item, index) => (
                <button
                  className={`discovery-card ${index === activeIndex ? 'discovery-card--active' : ''}`}
                  key={item.name}
                  onClick={() => setActiveIndex(index)}
                  type="button"
                  aria-pressed={index === activeIndex}
                >
                  <span className="discovery-card-media">
                    <Image
                      src={item.photo}
                      alt={item.alt}
                      fill
                      sizes="(max-width: 700px) 44vw, (max-width: 1000px) 32vw, 220px"
                      style={{ objectPosition: item.objectPosition }}
                    />
                    <span className="discovery-card-state">{index === activeIndex ? 'IN MIRROR' : 'TRY THIS'}</span>
                  </span>
                  <span className="discovery-card-meta">
                    <span><strong>{item.name}</strong><small>{item.category}</small></span>
                    <small>{item.source}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="persistent-mirror" aria-live="polite">
            <div className="persistent-mirror-bar">
              <span>wearIRL / MOTION TARGET</span>
              <span className="persistent-mirror-status"><i /> REFERENCE</span>
            </div>
            <div className="persistent-mirror-stage">
              <Image
                key={look.photo}
                className="persistent-mirror-image"
                src={look.photo}
                alt={`${look.alt} in the wearIRL mirror`}
                fill
                sizes="(max-width: 900px) 94vw, 650px"
                style={{ objectPosition: look.objectPosition }}
              />
              <div className="persistent-mirror-readout persistent-mirror-readout--top">
                <span>NATURAL MOTION</span><strong>WEBRTC / 720P</strong>
              </div>
              <div className="persistent-mirror-readout persistent-mirror-readout--bottom">
                <span>ACTIVE / {look.category.toUpperCase()}</span>
                <strong>{look.name}</strong>
                <small>The actual mirror keeps one camera stream alive and changes only the selected look.</small>
              </div>
            </div>
            <div className="persistent-mirror-controls">
              <button type="button" onClick={() => cycle(-1)}>Previous</button>
              <div className="persistent-stack-item">
                <span className="persistent-stack-thumb"><Image src={look.cutout} alt="" fill sizes="44px" /></span>
                <span><small>REFERENCE 0{activeIndex + 1} / 04</small><strong>{look.source} find</strong></span>
              </div>
              <button type="button" onClick={() => cycle(1)}>Next</button>
            </div>
          </div>
        </div>

        <div className="internet-studio-footer">
          <p><span>SEE IT</span><i>→</i><span>SELECT IT</span><i>→</i><span>TRY IT LIVE</span><i>→</i><span>SWITCH / SHOP</span></p>
          <Link className="button button--light" href="/mirror">Open the real mirror <span aria-hidden="true">↗</span></Link>
        </div>
      </div>
    </section>
  );
}
