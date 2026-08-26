'use client';

import Link from 'next/link';
import Image from 'next/image';
import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

type Person = 'man' | 'woman';

const looksByPerson = {
  man: [
    {
      name: 'Cobalt jacket',
      category: 'Outer layer',
      asset: '/generated/look-man-cobalt.png',
      thumb: '/demo/top-jacket-blue.svg',
      accent: 'blue',
      note: 'For when the algorithm gets it right.',
    },
    {
      name: 'Oat overshirt',
      category: 'Layering piece',
      asset: '/generated/look-man-oat.png',
      thumb: '/demo/top-overshirt.svg',
      accent: 'sand',
      note: 'Quiet, textured, and ready for everything.',
    },
    {
      name: 'Midnight bomber',
      category: 'Outer layer',
      asset: '/generated/look-man-midnight.png',
      thumb: '/demo/top-bomber.svg',
      accent: 'ink',
      note: 'The one that makes every tab look expensive.',
    },
  ],
  woman: [
    {
      name: 'Cobalt blazer dress',
      category: 'Tailored dress',
      asset: '/generated/look-woman-cobalt.png',
      thumb: '/demo/top-jacket-blue.svg',
      accent: 'blue',
      note: 'Sharp tailoring with electric confidence.',
    },
    {
      name: 'Oat trench dress',
      category: 'Belted dress',
      asset: '/generated/look-woman-oat.png',
      thumb: '/demo/top-overshirt.svg',
      accent: 'sand',
      note: 'Soft structure, strong point of view.',
    },
    {
      name: 'Midnight slip',
      category: 'Dress + bomber',
      asset: '/generated/look-woman-midnight.png',
      thumb: '/demo/top-bomber.svg',
      accent: 'ink',
      note: 'After-dark ease with a little edge.',
    },
  ],
} as const;

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

function useMovablePerson(maximumX: number, maximumY: number) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const drag = useRef({
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.current.startX;
    const deltaY = event.clientY - drag.current.startY;
    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) drag.current.moved = true;
    setPosition({
      x: clamp(drag.current.originX + deltaX, -maximumX, maximumX),
      y: clamp(drag.current.originY + deltaY, -maximumY, maximumY),
    });
  };

  const finishPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current.pointerId !== event.pointerId) return;
    if (!drag.current.moved) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const relativeX = (event.clientX - bounds.left) / bounds.width;
      const relativeY = (event.clientY - bounds.top) / bounds.height;
      setPosition({
        x: clamp((relativeX - 0.5) * maximumX * 2, -maximumX, maximumX),
        y: clamp((relativeY - 0.52) * maximumY * 2, -maximumY, maximumY),
      });
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drag.current.pointerId = -1;
    setIsDragging(false);
  };

  const cancelPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drag.current.pointerId = -1;
    setIsDragging(false);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const step = event.shiftKey ? 24 : 10;
    if (event.key === 'Home') {
      event.preventDefault();
      setPosition({ x: 0, y: 0 });
      return;
    }
    const directions: Record<string, { x: number; y: number }> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    setPosition((current) => ({
      x: clamp(current.x + direction.x, -maximumX, maximumX),
      y: clamp(current.y + direction.y, -maximumY, maximumY),
    }));
  };

  return {
    position,
    isDragging,
    reset: () => setPosition({ x: 0, y: 0 }),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishPointer,
      onPointerCancel: cancelPointer,
      onKeyDown,
    },
  };
}

const steps = [
  ['01', 'Spot something', 'A jacket on a product page. A fit in a Reel. A look in the wild.'],
  ['02', 'Drop it in', 'wearIRL pulls the piece from the internet and places it in your mirror.'],
  ['03', 'Feel the yes', 'Turn, move, save the look, and shop it when it feels like you.'],
];

export default function Home() {
  const [person, setPerson] = useState<Person>('man');
  const [activeLook, setActiveLook] = useState(0);
  const looks = looksByPerson[person];
  const look = looks[activeLook];
  const heroMove = useMovablePerson(115, 65);
  const studioMove = useMovablePerson(145, 75);

  const choosePerson = (nextPerson: Person) => {
    setPerson(nextPerson);
    setActiveLook(0);
    heroMove.reset();
    studioMove.reset();
  };

  const chooseLook = (index: number) => {
    setActiveLook(index);
    heroMove.reset();
    studioMove.reset();
  };

  const heroPersonStyle = {
    '--move-x': `${heroMove.position.x}px`,
    '--move-y': `${heroMove.position.y}px`,
  } as CSSProperties;
  const studioPersonStyle = {
    '--move-x': `${studioMove.position.x}px`,
    '--move-y': `${studioMove.position.y}px`,
  } as CSSProperties;

  return (
    <main className="wearirl-site">
      <div className="site-grain" aria-hidden="true" />

      <header className="site-nav container">
        <a className="brand" href="#top" aria-label="wearIRL home">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </span>
          <span>wear<span className="brand-irl">IRL</span></span>
        </a>

        <nav className="nav-links" aria-label="Main navigation">
          <a href="#how">How it works</a>
          <a href="#studio">The mirror</a>
          <a href="#manifesto">Why IRL</a>
        </nav>

        <Link className="nav-cta" href="/mirror">
          Try the mirror <span aria-hidden="true">↗</span>
        </Link>
      </header>

      <section className="hero container" id="top">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-pulse" /> Virtual fitting room / 001</p>
          <h1>
            Put the <em>scroll</em>
            <br />
            <span className="hero-outline">on.</span>
          </h1>
          <p className="hero-description">
            wearIRL turns anything you find online into a fitting room. See the look, feel the look, make it yours.
          </p>
          <div className="hero-actions">
            <Link className="button button--dark" href="/mirror">
              Open your mirror <span aria-hidden="true">→</span>
            </Link>
            <a className="text-link" href="#how">See how it works <span aria-hidden="true">↓</span></a>
          </div>

          <div className="hero-proof">
            <span className="proof-pulse" aria-hidden="true" />
            <p><strong>One continuous mirror</strong><br />every look, no camera restart.</p>
          </div>
        </div>

        <div className="hero-visual" aria-label="wearIRL virtual try-on preview">
          <div className="visual-index">A / 01</div>
          <div className="visual-caption">Your feed,<br />now fitting.</div>

          <div className="mirror-window">
            <div className="mirror-topbar">
              <span className="mirror-dots"><i /><i /><i /></span>
              <span>wearIRL / motion preview</span>
              <span className="mirror-topbar-status">● interactive</span>
            </div>
            <div
              className={`mirror-stage movable-stage ${heroMove.isDragging ? 'is-dragging' : ''}`}
              tabIndex={0}
              role="group"
              aria-label={`Interactive mirror showing ${person} in ${look.name}. Drag, tap, or use arrow keys to move the person. Press Home to reset.`}
              {...heroMove.handlers}
            >
              <div className="stage-grid" />
              <div className="stage-crosshair stage-crosshair--one" />
              <div className="stage-crosshair stage-crosshair--two" />
              <div className="stage-copy stage-copy--top">LOOK / 0{activeLook + 1}</div>
              <div className="stage-copy stage-copy--bottom">DRAG OR TAP</div>
              <div
                className="hero-model-controls"
                aria-label="Mirror model and outfit controls"
                onPointerDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <span className="hero-control-label">MODEL</span>
                <div className="hero-control-row" role="group" aria-label="Choose a model">
                  {(['man', 'woman'] as const).map((option) => (
                    <button
                      className={`hero-control-button ${person === option ? 'hero-control-button--active' : ''}`}
                      key={option}
                      onClick={() => choosePerson(option)}
                      type="button"
                      aria-pressed={person === option}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                <span className="hero-control-label">LOOK</span>
                <div className="hero-control-row" role="group" aria-label="Choose an outfit">
                  {looks.map((item, index) => (
                    <button
                      className={`hero-control-button hero-control-button--number ${activeLook === index ? 'hero-control-button--active' : ''}`}
                      key={item.name}
                      onClick={() => chooseLook(index)}
                      type="button"
                      aria-label={`Look ${index + 1}: ${item.name}`}
                      aria-pressed={activeLook === index}
                    >
                      0{index + 1}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className={`model model--hero movable-person ${heroMove.isDragging ? 'is-dragging' : ''}`}
                style={heroPersonStyle}
              >
                <Image
                  key={`${person}-${look.name}-hero`}
                  src={look.asset}
                  alt={`${person === 'man' ? 'Man' : 'Woman'} wearing ${look.name} in the wearIRL mirror`}
                  fill
                  sizes="(max-width: 600px) 70vw, 410px"
                  draggable={false}
                  loading="eager"
                  fetchPriority="high"
                />
              </div>
              <div className="mirror-floor" />
            </div>
          </div>

          <div className="floating-note floating-note--live">
            <span className="note-dot" />
            <span>MOTION PREVIEW</span>
            <strong>MODEL A</strong>
          </div>
          <div className="floating-note floating-note--drag">
            <span className="drag-cross" aria-hidden="true">＋</span>
            <span>drag anything<br />from anywhere</span>
          </div>
          <div className="visual-sticker" aria-hidden="true">IRL<br /><span>＞</span></div>
        </div>
      </section>

      <div className="marquee" aria-label="wearIRL is a virtual fitting room">
        <div className="marquee-track">
          <span>DRAG IT IN</span><b>✳</b><span>TRY IT ON</span><b>✳</b><span>MAKE IT YOURS</span><b>✳</b><span>DRAG IT IN</span><b>✳</b><span>TRY IT ON</span><b>✳</b><span>MAKE IT YOURS</span><b>✳</b>
        </div>
      </div>

      <section className="how-section container" id="how">
        <div className="section-kicker"><span>02</span><span>FROM TAB TO TRY-ON</span></div>
        <div className="how-intro">
          <h2>The internet is<br /><em>your closet</em> now.</h2>
          <p>Every saved post is a maybe. wearIRL makes the maybe tangible — before your cart, before the checkout, before the regret.</p>
        </div>
        <div className="step-list">
          {steps.map(([number, title, copy]) => (
            <article className="step" key={number}>
              <span className="step-number">{number}</span>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
              <span className="step-arrow" aria-hidden="true">↘</span>
            </article>
          ))}
        </div>
      </section>

      <section className="studio-section" id="studio">
        <div className="container">
          <div className="section-kicker section-kicker--light"><span>03</span><span>THE wearIRL STUDIO</span></div>
          <div className="studio-heading">
            <h2>One body.<br /><span>Endless tabs.</span></h2>
            <p>Pick a look below. This is the tiny version of the magic — the real thing gets a camera, a garment, and you.</p>
          </div>

          <div className="studio-layout">
            <div className={`studio-mirror studio-mirror--${look.accent}`}>
              <div className="studio-mirror-meta"><span>{person.toUpperCase()} / LOOK 0{activeLook + 1}</span><span>● READY</span></div>
              <div
                className={`studio-stage movable-stage ${studioMove.isDragging ? 'is-dragging' : ''}`}
                tabIndex={0}
                role="group"
                aria-label={`Interactive studio showing ${person} in ${look.name}. Drag, tap, or use arrow keys to move the person. Press Home to reset.`}
                {...studioMove.handlers}
              >
                <div className="studio-rays" />
                <div
                  className={`studio-model studio-model--real movable-person ${studioMove.isDragging ? 'is-dragging' : ''}`}
                  style={studioPersonStyle}
                >
                  <Image
                    key={`${person}-${look.name}-studio`}
                    src={look.asset}
                    alt={`${person === 'man' ? 'Man' : 'Woman'} wearing ${look.name} in the wearIRL studio`}
                    fill
                    sizes="(max-width: 900px) 74vw, 570px"
                    draggable={false}
                    loading="eager"
                  />
                </div>
                <div className="studio-scanline" />
                <span className="studio-tag">{look.category}</span>
              </div>
              <div className="studio-mirror-bottom"><span>{person.toUpperCase()} MODEL</span><span className="studio-cursor">✣</span><span>FIT / {look.name.toUpperCase()}</span></div>
            </div>

            <div className="look-selector">
              <div className="person-selector" role="group" aria-label="Choose a model">
                {(['man', 'woman'] as const).map((option) => (
                  <button
                    className={`person-button ${person === option ? 'person-button--active' : ''}`}
                    key={option}
                    onClick={() => choosePerson(option)}
                    type="button"
                    aria-pressed={person === option}
                  >
                    <span>Choose</span>
                    <strong>{option}</strong>
                    <i aria-hidden="true">0{option === 'man' ? '1' : '2'}</i>
                  </button>
                ))}
              </div>
              <div className="selector-heading"><span>{person} wardrobe</span><span>03 outfits</span></div>
              <div className="look-buttons" role="list" aria-label={`${person} outfit options`}>
                {looks.map((item, index) => (
                  <button
                    className={`look-button ${index === activeLook ? 'look-button--active' : ''}`}
                    key={`${person}-${item.name}`}
                    onClick={() => chooseLook(index)}
                    type="button"
                    aria-label={`Preview ${item.name}`}
                    aria-pressed={index === activeLook}
                  >
                    <span className="look-thumb"><Image src={item.thumb} alt="" fill sizes="54px" /></span>
                    <span className="look-info"><strong>{item.name}</strong><small>{item.category}</small></span>
                    <span className="look-index">0{index + 1}</span>
                  </button>
                ))}
              </div>
              <p className="selector-note">“{look.note}”</p>
              <Link className="button button--light" href="/mirror">Try your own look <span aria-hidden="true">↗</span></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="manifesto-section container" id="manifesto">
        <div className="manifesto-label">THE IRL RULE</div>
        <div className="manifesto-copy">
          <p className="manifesto-big">Looking is easy.<br /><em>Knowing is everything.</em></p>
          <p className="manifesto-small">We are building the layer between inspiration and intention — a better way to decide what belongs in your life, not just your feed.</p>
        </div>
        <div className="manifesto-stamp">WEAR<br /><span>WHAT</span><br />YOU<br /><i>MEAN</i></div>
      </section>

      <footer className="site-footer container">
        <div className="footer-cta"><p className="eyebrow"><span className="eyebrow-pulse" /> Your next look is already open</p><h2>See you<br /><em>in the mirror.</em></h2><Link className="button button--dark" href="/mirror">Start trying on <span aria-hidden="true">→</span></Link></div>
        <div className="footer-bottom"><a className="brand" href="#top"><span className="brand-mark" aria-hidden="true"><span /><span /></span><span>wear<span className="brand-irl">IRL</span></span></a><span>© 2026 wearIRL</span><span>made for the curious</span><a href="#top">back to top ↑</a></div>
      </footer>
    </main>
  );
}
