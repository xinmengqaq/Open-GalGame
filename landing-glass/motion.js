/* GSAP character-motion layer. Optional: the page keeps working without it. */
(() => {
  if (!window.gsap || !window.ScrollTrigger) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;

  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  document.documentElement.classList.add('motion-ready');

  const q = (selector, scope = document) => scope.querySelector(selector);
  const qa = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const random = gsap.utils.random;
  const fine = window.matchMedia('(pointer: fine)');

  const magnetic = (el, strength = 5) => {
    if (!el || !fine.matches) return;
    const setX = gsap.quickTo(el, 'x', { duration: .4, ease: 'power3' });
    const setY = gsap.quickTo(el, 'y', { duration: .4, ease: 'power3' });
    el.addEventListener('pointermove', (event) => {
      const rect = el.getBoundingClientRect();
      setX(((event.clientX - rect.left) / rect.width - .5) * strength);
      setY(((event.clientY - rect.top) / rect.height - .5) * strength);
    });
    el.addEventListener('pointerleave', () => {
      setX(0);
      setY(0);
    });
  };

  /* Hero: copy, brush and collage settle in. Header stays untouched. */
  const heroIntro = () => {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.from('.eyebrow', { y: 10, autoAlpha: 0, duration: .55 })
      .from('#hero-title .line', {
        yPercent: 55, autoAlpha: 0, rotateX: -16, transformPerspective: 900,
        stagger: .09, duration: .85
      }, '-=.25')
      .from('.accent', { scale: 1.35, transformOrigin: '50% 70%', duration: .7, ease: 'expo.out' }, '-=.5')
      .from('.brush', { scaleX: .12, transformOrigin: '0% 55%', autoAlpha: 0, duration: .75 }, '-=.55')
      .from('.lead', { y: 12, autoAlpha: 0, duration: .55 }, '-=.35')
      .from('.actions > *', { autoAlpha: 0, stagger: .08, duration: .5 }, '-=.35')
      .from('.meta', { autoAlpha: 0, duration: .45 }, '-=.3')
      .from('.collage .shot-card', {
        y: 26, autoAlpha: 0, scale: .94, rotate: (i) => [-3, 2, -1.6][i] || 0,
        transformOrigin: '50% 60%', stagger: .08, duration: .8, ease: 'power2.out'
      }, '-=.55')
      .from('.collage .orbit', { autoAlpha: 0, scale: .92, duration: .8 }, '-=.7')
      .from('.collage .rays, .collage .spark', { autoAlpha: 0, scale: .6, stagger: .06, duration: .5 }, '-=.55');

    gsap.to('.collage .spark', {
      scale: 1.18, autoAlpha: .55, duration: 2.2, ease: 'sine.inOut',
      yoyo: true, repeat: -1, delay: 1.6
    });
  };

  /* Section heads fade in via CSS; GSAP only draws the chapter divider. */
  const sectionHeads = () => {
    qa('.act + .act').forEach((act) => {
      gsap.fromTo(act, { '--line': 0 }, {
        '--line': 1, duration: 1.1, ease: 'power2.inOut',
        scrollTrigger: { trigger: act, start: 'top 82%', once: true }
      });
    });
  };

  /* 01: edges draw, a hand brings the scene card onto the table. */
  const arrange = () => {
    const stage = q('.stage-arrange');
    if (!stage) return;

    const edges = qa('.edge', stage);
    edges.forEach((path) => {
      if (!path.getTotalLength) return;
      const length = path.getTotalLength();
      gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });
    });
    if (edges.length) {
      gsap.to(edges, {
        strokeDashoffset: 0, duration: 1.3, stagger: .07, ease: 'power2.inOut',
        scrollTrigger: { trigger: stage, start: 'top 72%', once: true }
      });
    }

    gsap.from(qa('.stage-toolbar, .stage-tag', stage), {
      autoAlpha: 0, y: -6, stagger: .06, duration: .55,
      scrollTrigger: { trigger: stage, start: 'top 75%', once: true }
    });

    const pointer = document.createElement('div');
    pointer.className = 'stage-pointer';
    pointer.setAttribute('aria-hidden', 'true');
    pointer.innerHTML = '<svg viewBox="0 0 24 28" fill="currentColor"><path d="M3 2.2 20.5 13.1l-7.4 2.3-3.3 8.2L3 2.2Z"/></svg>';
    stage.appendChild(pointer);

    const card = q('.card-scene', stage) || q('.card-line', stage);
    ScrollTrigger.create({
      trigger: stage, start: 'top 55%', once: true,
      onEnter: () => {
        const stageRect = stage.getBoundingClientRect();
        const cardRect = card ? card.getBoundingClientRect() : null;
        const targetX = cardRect ? cardRect.left - stageRect.left + cardRect.width / 2 : stageRect.width * .4;
        const targetY = cardRect ? cardRect.top - stageRect.top + cardRect.height / 2 : stageRect.height * .35;
        const startX = stageRect.width * .88;
        const startY = 42;

        gsap.set(pointer, { x: startX, y: startY, autoAlpha: 0 });
        const tl = gsap.timeline({
          delay: .55,
          onComplete: () => card?.classList.remove('is-picked')
        });

        tl.to(pointer, { autoAlpha: 1, duration: .2 })
          .to(pointer, { x: targetX, y: targetY, duration: 1.1, ease: 'power3.inOut' })
          .add(() => card?.classList.add('is-picked'))
          .to(pointer, { duration: .5 })
          .to(pointer, { x: targetX + 48, y: targetY + 34, duration: .7, ease: 'power2.inOut' })
          .to(pointer, { autoAlpha: 0, duration: .3 }, '-=.15');
      }
    });
  };

  /* 02: the canvas is scanned, the WebGAL script is written, then previewed. */
  const read = () => {
    const root = q('[data-read]');
    if (!root) return;

    const board = q('.reader-board', root);
    const beam = q('.reader-beam', root);
    const cards = qa('.read-card', root);
    const checks = qa('.read-check', root);
    const paths = qa('.reader-path', root);
    const tokens = qa('.reader-token', root);
    const spark = q('.reader-spark', root);
    const lines = qa('.script-line', root);
    const frame = q('.webgal-frame', root);
    const art = q('.webgal-art', frame);
    const status = q('.reader-status', root);

    gsap.set(checks, { autoAlpha: .12, scale: .6 });
    gsap.set(beam, { autoAlpha: 0 });
    gsap.set(tokens, { autoAlpha: 0 });
    gsap.set(lines, { clipPath: 'inset(0 100% 0 0)', autoAlpha: .45 });
    gsap.set(art, { autoAlpha: 0, scale: 1.045, transformOrigin: '50% 55%' });
    gsap.set(status, { autoAlpha: 0 });

    const tl = gsap.timeline({
      paused: true,
      defaults: { ease: 'power2.out' }
    });

    const travel = Math.max(board?.clientHeight || 360, 240);
    tl.to(beam, { autoAlpha: 1, duration: .25 }, 0)
      .fromTo(beam,
        { y: -34 },
        { y: travel + 34, duration: 1.45, ease: 'power1.inOut' },
        0
      )
      .to(beam, { autoAlpha: 0, duration: .3 }, 1.3);

    cards.forEach((card, index) => {
      const at = .16 + index * .21;
      tl.to(card, { y: -2, duration: .16, yoyo: true, repeat: 1, ease: 'power2.inOut' }, at)
        .add(() => card.classList.add('is-read'), at + .08)
        .to(checks[index], { autoAlpha: 1, scale: 1, duration: .32, ease: 'back.out(2.2)' }, at + .1);
    });

    paths.forEach((path, index) => {
      if (!path.getTotalLength || !tokens[index]) return;
      const length = path.getTotalLength();
      const proxy = { t: 0 };
      const at = .5 + index * .14;
      tl.set(tokens[index], { autoAlpha: 1 }, at)
        .to(proxy, {
          t: 1, duration: .82, ease: 'power1.inOut',
          onUpdate: () => {
            const point = path.getPointAtLength(proxy.t * length);
            tokens[index].setAttribute('cx', point.x);
            tokens[index].setAttribute('cy', point.y);
          }
        }, at)
        .set(tokens[index], { autoAlpha: 0 }, at + .82);
    });

    if (spark) {
      tl.fromTo(spark,
        { scale: .35, autoAlpha: 0 },
        { scale: 1, autoAlpha: 1, duration: .6, ease: 'back.out(2)' },
        2.2
      );
    }

    lines.forEach((line, index) => {
      const at = 1.05 + index * .23;
      tl.to(line, {
        clipPath: 'inset(0 0% 0 0)', autoAlpha: 1, duration: .5, ease: 'power3.out'
      }, at)
        .fromTo(line,
          { backgroundColor: 'rgba(212, 136, 140, .16)' },
          { backgroundColor: 'rgba(212, 136, 140, 0)', duration: .7, clearProps: 'backgroundColor' },
          at
        );
    });

    tl.fromTo(art,
      { autoAlpha: 0, scale: 1.045 },
      { autoAlpha: 1, scale: 1, duration: .9, ease: 'power2.out' },
      2.05
    )
      .fromTo(status,
        { autoAlpha: 0, y: 6 },
        { autoAlpha: 1, y: 0, duration: .5 },
        4.05
      );

    ScrollTrigger.create({
      trigger: root,
      start: 'top 68%',
      once: true,
      onEnter: () => tl.play()
    });
  };

  /* 03: the desk tilts under the pointer; approval throws a few sparks. */
  const approve = () => {
    const root = q('[data-approve]');
    if (!root) return;

    const desk = q('.approve-desk', root);
    if (desk && fine.matches) {
      gsap.set(desk, { transformPerspective: 1000, transformOrigin: '50% 60%' });
      const rx = gsap.quickTo(desk, 'rotationX', { duration: .45, ease: 'power3' });
      const ry = gsap.quickTo(desk, 'rotationY', { duration: .45, ease: 'power3' });

      root.addEventListener('pointermove', (event) => {
        const rect = root.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - .5;
        const y = (event.clientY - rect.top) / rect.height - .5;
        rx(-y * 1.6);
        ry(x * 1.8);
      });
      root.addEventListener('pointerleave', () => {
        rx(0);
        ry(0);
      });
    }

    const btn = q('[data-approve-btn]', root);
    const stamp = q('.proof-stamp', root);
    if (btn && desk && stamp) {
      btn.addEventListener('click', () => {
        const stampRect = stamp.getBoundingClientRect();
        const deskRect = desk.getBoundingClientRect();

        for (let i = 0; i < 10; i += 1) {
          const spark = document.createElement('i');
          spark.className = 'spark-piece';
          spark.style.left = `${stampRect.left - deskRect.left + stampRect.width / 2}px`;
          spark.style.top = `${stampRect.top - deskRect.top + stampRect.height / 2}px`;
          spark.style.background = i % 3 === 0 ? '#8b6aa8' : i % 3 === 1 ? '#f4d8c9' : 'var(--coral)';
          desk.appendChild(spark);

          const angle = random(-Math.PI, Math.PI);
          const distance = random(35, 110);
          gsap.fromTo(spark,
            { x: 0, y: 0, scale: random(.7, 1.2), autoAlpha: 1 },
            {
              x: Math.cos(angle) * distance,
              y: Math.sin(angle) * distance + 24,
              scale: 0, autoAlpha: 0,
              duration: random(.55, 1), ease: 'power2.out',
              onComplete: () => spark.remove()
            }
          );
        }
      });
    }

    magnetic(btn, 5);
  };

  /* FAQ: answers unfurl with the existing disclosure logic. */
  const faq = () => {
    qa('.faq-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = btn.closest('.faq-item');
        const inner = item?.querySelector('.faq-a-inner');
        if (!inner || btn.getAttribute('aria-expanded') !== 'true') return;
        gsap.fromTo(inner,
          { y: -8, autoAlpha: 0 },
          { y: 0, autoAlpha: 1, duration: .4, ease: 'power2.out' }
        );
      });
    });
  };

  /* Closing card: the CSS reveal owns opacity, so only the button gets magnetism. */
  const cta = () => {
    magnetic(q('.cta-card .btn'));
  };

  /* A little paper dust in the air; it keeps the page from feeling static. */
  const ambient = () => {
    const layer = document.createElement('div');
    layer.className = 'motion-ambient';
    layer.setAttribute('aria-hidden', 'true');

    const count = window.matchMedia('(max-width: 700px)').matches ? 9 : 15;
    for (let i = 0; i < count; i += 1) {
      const mote = document.createElement('i');
      mote.style.left = `${random(0, 100)}vw`;
      mote.style.top = `${random(0, 100)}vh`;
      mote.style.setProperty('--s', `${random(2, 5)}px`);
      mote.style.background = i % 3 === 0
        ? 'rgba(212, 136, 140, .38)'
        : i % 3 === 1 ? 'rgba(111, 77, 142, .26)' : 'rgba(255, 255, 255, .55)';
      layer.appendChild(mote);

      gsap.to(mote, {
        x: random(-30, 30), y: random(-50, -15), autoAlpha: random(.15, .5),
        duration: random(6, 11), repeat: -1, yoyo: true, ease: 'sine.inOut',
        delay: random(0, 4)
      });
    }

    document.body.appendChild(layer);
    gsap.to(layer, {
      y: -80, ease: 'none',
      scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 1.4 }
    });
  };

  const svgNS = 'http://www.w3.org/2000/svg';
  const svgNode = (tag, attrs = {}) => {
    const node = document.createElementNS(svgNS, tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
    return node;
  };

  /* Hero halo: the dashed orbit drifts, breathes and carries a travelling spark. */
  const halo = () => {
    const collage = q('.collage');
    const orbit = q('.orbit', collage);
    if (!collage || !orbit) return;

    const glow = document.createElement('span');
    glow.className = 'collage-glow';
    glow.setAttribute('aria-hidden', 'true');
    collage.prepend(glow);

    const rings = qa('ellipse, path', orbit);
    rings.forEach((ring, i) => {
      gsap.to(ring, {
        strokeDashoffset: i === 0 ? -36 : -30,
        duration: i === 0 ? 8 : 13,
        repeat: -1,
        ease: 'none'
      });
    });

    gsap.timeline({ delay: .5 })
      .fromTo(glow, { autoAlpha: 0, scale: .94 }, {
        autoAlpha: .55, scale: 1, duration: 1.2, ease: 'power2.out'
      })
      .to(glow, {
        autoAlpha: .9, scale: 1.06, duration: 5.2,
        repeat: -1, yoyo: true, ease: 'sine.inOut'
      });

    const comet = svgNode('ellipse', {
      class: 'orbit-comet',
      cx: 306,
      cy: 252,
      rx: 290,
      ry: 218,
      transform: 'rotate(-8 306 252)',
      fill: 'none',
      stroke: '#d4888c',
      'stroke-width': 2.4,
      'stroke-linecap': 'round',
      opacity: .5
    });
    orbit.appendChild(comet);

    const cometLength = comet.getTotalLength ? comet.getTotalLength() : 1600;
    gsap.set(comet, {
      strokeDasharray: `${cometLength * .075} ${cometLength}`,
      strokeDashoffset: 0
    });
    gsap.to(comet, {
      strokeDashoffset: -cometLength,
      duration: 19,
      repeat: -1,
      ease: 'none'
    });

    const runner = svgNode('g', { transform: 'rotate(-8 306 252)' });
    const trail = svgNode('circle', { r: 6, fill: 'rgba(212, 136, 140, .16)' });
    const dot = svgNode('circle', { class: 'orbit-runner', r: 2.5, fill: '#d4888c' });
    runner.append(trail, dot);
    orbit.appendChild(runner);

    const orbitT = { t: -Math.PI / 2 };
    const placeRunner = () => {
      const x = 306 + 290 * Math.cos(orbitT.t);
      const y = 252 + 218 * Math.sin(orbitT.t);
      trail.setAttribute('cx', x);
      trail.setAttribute('cy', y);
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
    };
    placeRunner();
    gsap.set(runner, { autoAlpha: 0 });
    gsap.to(runner, { autoAlpha: 1, duration: 1.4, delay: 2.8 });
    gsap.to(orbitT, {
      t: orbitT.t + Math.PI * 2, duration: 26, repeat: -1,
      ease: 'none', onUpdate: placeRunner
    });

    gsap.to(orbit, {
      scale: 1.012, rotation: 1.1, transformOrigin: '50% 50%',
      duration: 7.5, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 3
    });

    gsap.to('.collage .rays-a', {
      autoAlpha: .55, scale: .9, rotation: -3,
      duration: 2.8, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 3
    });
    gsap.to('.collage .rays-b', {
      autoAlpha: .55, scale: 1.08, rotation: 184,
      duration: 3.4, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 3.2
    });
    gsap.to('.collage .spark-a', {
      rotation: 45, duration: 9, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 3
    });

    if (fine.matches) {
      const orbitX = gsap.quickTo(orbit, 'x', { duration: .9, ease: 'power3' });
      const orbitY = gsap.quickTo(orbit, 'y', { duration: .9, ease: 'power3' });
      const glowX = gsap.quickTo(glow, 'x', { duration: 1.1, ease: 'power3' });
      const glowY = gsap.quickTo(glow, 'y', { duration: 1.1, ease: 'power3' });

      collage.addEventListener('pointermove', (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        const rect = collage.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / rect.width - .5;
        const ny = (event.clientY - rect.top) / rect.height - .5;
        orbitX(nx * -9);
        orbitY(ny * -9);
        glowX(nx * 7);
        glowY(ny * 7);
      });
      collage.addEventListener('pointerleave', () => {
        orbitX(0);
        orbitY(0);
        glowX(0);
        glowY(0);
      });
    }
  };

  /* Desk theatre: scraps, tape and doodles float over a three-depth paper desk. */
  const deskScene = () => {
    const compact = window.matchMedia('(max-width: 700px)').matches;
    const layer = document.createElement('div');
    layer.className = 'desk-bg';
    layer.setAttribute('aria-hidden', 'true');

    const groups = (compact ? [26, 54, 82] : [52, 104, 156]).map((y) => {
      const group = document.createElement('div');
      group.className = 'desk-layer';
      layer.appendChild(group);
      return { group, y };
    });

    const doodles = {
      star: '<path d="M32 5C34 20 37 24 52 27C37 30 34 34 32 49C30 34 27 30 12 27C27 24 30 20 32 5Z"/><path d="M48 40v11M42.5 45.5h11"/>',
      spiral: '<path d="M43 20c-9-3-19 3-18 13 1 9 13 12 19 5 5-6 1-14-6-13-6 1-8 7-4 10"/>',
      arrow: '<path d="M12 52c10-5 14-17 16-30"/><path d="m21 27 7-6 3 9"/>',
      heart: '<path d="M32 50C18 40 12 31 16 23c4-8 12-6 16 1 4-7 12-9 16-1 4 8-2 17-16 27Z"/>'
    };

    const cast = compact ? [
      { type: 'paper', group: 0, x: .6, y: 18, w: 116, h: 94, r: -14, o: .34 },
      { type: 'tape', group: 1, x: 99, y: 37, w: 88, h: 22, r: 26, o: .42 },
      { type: 'paper', group: 0, x: 99.2, y: 82, w: 132, h: 104, r: 12, o: .3 }
    ] : [
      { type: 'paper', group: 0, x: .7, y: 21, w: 164, h: 132, r: -16, o: .42 },
      { type: 'note', group: 0, x: 99.1, y: 83, w: 106, h: 106, r: 9, o: .4 },
      { type: 'paper', group: 0, x: 99.4, y: 54, w: 188, h: 146, r: 14, o: .36 },
      { type: 'tape', group: 1, x: 1.3, y: 11, w: 102, h: 26, r: -40, o: .56 },
      { type: 'tape', group: 1, x: 98.8, y: 29, w: 126, h: 28, r: 26, o: .5 },
      { type: 'polaroid', group: 1, x: 1.4, y: 73, w: 96, h: 116, r: -9, o: .42 },
      { type: 'tape', group: 1, x: 98.7, y: 66, w: 96, h: 22, r: -22, o: .44 },
      { type: 'doodle', group: 2, shape: 'star', x: 3.4, y: 43, w: 58, h: 58, r: -8, o: .5, tone: '#8a6aa8' },
      { type: 'doodle', group: 2, shape: 'spiral', x: 96.4, y: 47, w: 64, h: 64, r: 10, o: .42, tone: '#c98b8f' },
      { type: 'doodle', group: 2, shape: 'arrow', x: 91.8, y: 88, w: 60, h: 60, r: -14, o: .36, tone: '#7f9f99' },
      { type: 'doodle', group: 2, shape: 'heart', x: 4.6, y: 89, w: 44, h: 44, r: 12, o: .38, tone: '#c98b8f' }
    ];

    const movers = [];

    cast.forEach((desc, index) => {
      const piece = document.createElement('div');
      piece.className = 'desk-piece';
      piece.dataset.type = desc.type;
      piece.style.setProperty('--x', `${desc.x}vw`);
      piece.style.setProperty('--y', `${desc.y}vh`);
      piece.style.setProperty('--w', `${desc.w}px`);
      piece.style.setProperty('--h', `${desc.h}px`);
      piece.style.setProperty('--o', desc.o);
      if (desc.tone) piece.style.setProperty('--tone', desc.tone);

      const bob = document.createElement('span');
      bob.className = 'desk-bob';

      if (desc.type === 'paper') {
        bob.innerHTML = '<span class="desk-paper"></span>';
      } else if (desc.type === 'tape') {
        bob.innerHTML = '<span class="desk-tape"></span>';
      } else if (desc.type === 'note') {
        bob.innerHTML = '<span class="desk-note"></span>';
      } else if (desc.type === 'polaroid') {
        bob.innerHTML = '<span class="desk-polaroid"><i></i></span>';
      } else {
        bob.innerHTML = `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${doodles[desc.shape] || doodles.star}</svg>`;
      }

      piece.appendChild(bob);
      groups[desc.group].group.appendChild(piece);

      gsap.set(bob, { rotation: desc.r });
      gsap.from(piece, {
        autoAlpha: 0, scale: .92, duration: 1,
        delay: .15 + index * .05, ease: 'power2.out'
      });
      gsap.to(bob, {
        y: random(-11, -5),
        rotation: desc.r + random(-4, 4),
        scale: random(.975, 1.025),
        duration: random(7, 12),
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        delay: random(0, 4)
      });

      if (fine.matches) {
        movers.push({
          setX: gsap.quickTo(piece, 'x', { duration: .85, ease: 'power3' }),
          setY: gsap.quickTo(piece, 'y', { duration: .85, ease: 'power3' }),
          strength: 6 + desc.group * 6
        });
      }
    });

    const lamp = document.createElement('span');
    lamp.className = 'desk-lamp';
    layer.prepend(lamp);
    gsap.set(lamp, {
      x: window.innerWidth * .6,
      y: window.innerHeight * .32,
      xPercent: -50,
      yPercent: -50
    });

    let lampX = null;
    let lampY = null;

    if (fine.matches) {
      lampX = gsap.quickTo(lamp, 'x', { duration: 1.8, ease: 'power3' });
      lampY = gsap.quickTo(lamp, 'y', { duration: 1.8, ease: 'power3' });

      let frame = 0;
      let px = 0;
      let py = 0;
      const drift = () => {
        frame = 0;
        movers.forEach((mover) => {
          mover.setX(px * mover.strength);
          mover.setY(py * mover.strength);
        });
        lampX(px * 90 + window.innerWidth * .6);
        lampY(py * 60 + window.innerHeight * .32);
      };

      window.addEventListener('pointermove', (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        px = event.clientX / window.innerWidth - .5;
        py = event.clientY / window.innerHeight - .5;
        if (!frame) frame = window.requestAnimationFrame(drift);
      }, { passive: true });
    }

    groups.forEach(({ group, y }) => {
      gsap.to(group, {
        y: -y, ease: 'none',
        scrollTrigger: {
          trigger: document.body,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1.1
        }
      });
    });

    document.body.appendChild(layer);
  };

  /* A stitched story line runs down the page and is drawn by scrolling. */
  const storyThread = () => {
    if (window.matchMedia('(max-width: 900px)').matches) return;

    const wrap = document.createElement('div');
    wrap.className = 'desk-thread';
    wrap.setAttribute('aria-hidden', 'true');

    const svg = svgNode('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none' });
    const xs = [.982, .942, .978, .906, .97, .946, .984];
    let d = `M${xs[0] * 1000} 0`;
    for (let i = 1; i < xs.length; i += 1) {
      const prevX = xs[i - 1] * 1000;
      const x = xs[i] * 1000;
      const y0 = ((i - 1) / (xs.length - 1)) * 1000;
      const y1 = (i / (xs.length - 1)) * 1000;
      const mid = (y0 + y1) / 2;
      d += `C${prevX} ${mid},${x} ${mid},${x} ${y1}`;
    }

    const base = svgNode('path', { class: 'thread-base', d });
    const draw = svgNode('path', { class: 'thread-draw', d });
    svg.append(base, draw);
    wrap.appendChild(svg);

    const bead = document.createElement('span');
    bead.className = 'thread-bead';
    wrap.appendChild(bead);
    document.body.appendChild(wrap);

    const length = draw.getTotalLength();
    gsap.set(draw, { strokeDasharray: length, strokeDashoffset: length });

    // The bead straddles the path point; keep its lower half inside the page so
    // the decoration never extends the document past the body background.
    const beadRadius = 3;
    let height = 0;
    let progress = 0;

    const place = (next) => {
      progress = next;
      const at = length * progress;
      draw.style.strokeDashoffset = String(length - at);
      const point = draw.getPointAtLength(at);
      bead.style.left = `${point.x / 10}%`;
      bead.style.top = `${Math.min((point.y / 1000) * height, height - beadRadius)}px`;
      bead.style.opacity = progress > .02 ? '1' : '0';
    };

    // Measure the body, not documentElement.scrollHeight: the latter already
    // counts this thread's own overflow and would feed back into page height.
    const syncHeight = () => {
      height = document.body.getBoundingClientRect().height;
      wrap.style.height = `${height}px`;
      place(progress);
    };
    syncHeight();

    ScrollTrigger.create({
      trigger: document.body,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => place(self.progress),
      onRefresh: (self) => place(self.progress)
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(syncHeight).observe(document.body);
    }
  };

  const init = () => {
    const run = (fn) => {
      try { fn(); } catch (error) { /* motion is optional; never break the page */ }
    };

    run(ambient);
    run(heroIntro);
    run(halo);
    run(deskScene);
    run(storyThread);
    run(sectionHeads);
    run(arrange);
    run(read);
    run(approve);
    run(faq);
    run(cta);

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => ScrollTrigger.refresh()).catch(() => {});
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
