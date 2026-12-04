/* Cursor-theatre layer: proximity, press and pick-up feedback for the hero. */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches || !window.gsap) return;

  const { gsap } = window;
  const fine = window.matchMedia('(pointer: fine)');
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const random = gsap.utils.random;
  const q = (selector, scope = document) => scope.querySelector(selector);
  const qa = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  document.documentElement.classList.add('pointer-ready');

  const flecks = (parent, x, y, palette, count = 6) => {
    for (let index = 0; index < count; index += 1) {
      const fleck = document.createElement('span');
      fleck.className = 'ink-fleck';
      fleck.setAttribute('aria-hidden', 'true');
      fleck.style.left = `${x}px`;
      fleck.style.top = `${y}px`;
      fleck.style.width = `${random(2, 5)}px`;
      fleck.style.height = `${random(4, 10)}px`;
      fleck.style.background = palette[index % palette.length];
      fleck.style.borderRadius = `${random(0, 2)}px`;
      parent.appendChild(fleck);

      const angle = random(-Math.PI, Math.PI);
      const distance = random(18, 64);
      gsap.fromTo(fleck,
        { x: 0, y: 0, rotation: random(-35, 35), scale: random(.6, 1.25), autoAlpha: 1 },
        {
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance + random(6, 22),
          rotation: random(-170, 170),
          scale: 0,
          autoAlpha: 0,
          duration: random(.4, .8),
          ease: 'power2.out',
          onComplete: () => fleck.remove()
        }
      );
    }
  };

  /* Each headline glyph becomes a loose paper cut-out that lifts near the cursor. */
  const headline = () => {
    const title = q('#hero-title');
    const copy = q('.copy');
    if (!title || !copy) return;

    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) {
      if (walker.currentNode.nodeValue.trim()) textNodes.push(walker.currentNode);
    }

    textNodes.forEach((node) => {
      const fragment = document.createDocumentFragment();
      Array.from(node.nodeValue).forEach((character) => {
        if (!character.trim()) {
          fragment.appendChild(document.createTextNode(character));
          return;
        }
        const glyph = document.createElement('span');
        glyph.className = 'ink-char';
        glyph.textContent = character;
        fragment.appendChild(glyph);
      });
      node.replaceWith(fragment);
    });

    const glyphs = qa('.ink-char', title);
    if (!glyphs.length) return;

    // Per-glyph boxes would otherwise be announced character-by-character.
    const label = qa('.line', title)
      .map((line) => line.textContent.replace(/\s+/g, ''))
      .join('');
    title.setAttribute('aria-label', label);
    qa('.line', title).forEach((line) => line.setAttribute('aria-hidden', 'true'));

    const focal = q('.accent .ink-char', title);
    const brush = q('.brush', title);
    const accent = q('.accent', title);
    const setters = glyphs.map((glyph) => ({
      glyph,
      x: gsap.quickTo(glyph, 'x', { duration: .42, ease: 'power3' }),
      y: gsap.quickTo(glyph, 'y', { duration: .42, ease: 'power3' }),
      rotate: gsap.quickTo(glyph, 'rotation', { duration: .52, ease: 'power3' }),
      scale: gsap.quickTo(glyph, 'scale', { duration: .42, ease: 'power3' })
    }));

    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;

    const reset = () => {
      setters.forEach((setter) => {
        setter.x(0);
        setter.y(0);
        setter.rotate(0);
        setter.scale(1);
        setter.glyph.style.setProperty('--lift', '0');
      });
    };

    const paint = () => {
      frame = 0;
      const bounds = glyphs.map((glyph) => {
        const rect = glyph.getBoundingClientRect();
        return {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          size: Math.min(rect.width, rect.height)
        };
      });

      bounds.forEach((box, index) => {
        const setter = setters[index];
        const reach = 116 + box.size * .62;
        const dx = box.x - pointerX;
        const dy = box.y - pointerY;
        const distance = Math.hypot(dx, dy);
        let influence = clamp(1 - distance / reach, 0, 1);
        influence = influence * influence * (3 - 2 * influence);
        if (setter.glyph === focal) influence = Math.min(1.25, influence * 1.4);

        const lean = clamp(dx / reach, -1, 1);
        setter.x(lean * 8 * influence);
        setter.y(-18 * influence);
        setter.rotate(lean * 7 * influence);
        setter.scale(1 + .045 * influence);
        setter.glyph.style.setProperty('--lift', influence.toFixed(3));
      });
    };

    const move = (event) => {
      if (event.pointerType === 'touch') return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    const leave = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      reset();
    };

    copy.addEventListener('pointermove', move, { passive: true });
    copy.addEventListener('pointerleave', leave);
    copy.addEventListener('pointercancel', leave);
    window.addEventListener('blur', leave);

    title.addEventListener('pointerdown', () => {
      reset();
      if (brush) {
        gsap.fromTo(brush,
          { scaleX: 1, y: 0 },
          { scaleX: 1.025, y: -1, duration: .16, yoyo: true, repeat: 1, ease: 'power2.out', overwrite: true }
        );
      }
    });

    if (accent && brush && fine.matches) {
      accent.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'touch') return;
        gsap.to(brush, { scaleX: 1.014, y: -1, duration: .45, ease: 'power2.out' });
      });
      accent.addEventListener('pointerleave', () => {
        gsap.to(brush, { scaleX: 1, y: 0, duration: .5, ease: 'power2.out' });
      });
    }
  };

  /* Solid controls get a cursor sheen, a magnetic lean, a press squash and ink ripples. */
  const inkButton = (el, { strength = 6, tilt = 1, press = .965 } = {}) => {
    if (!el) return;
    el.classList.add('is-inkable');

    const layer = document.createElement('span');
    layer.className = 'btn-ink-layer';
    layer.setAttribute('aria-hidden', 'true');

    const sheen = document.createElement('span');
    sheen.className = 'btn-sheen';
    layer.appendChild(sheen);
    el.appendChild(layer);

    let pressed = false;

    el.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      const rect = el.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = (event.clientY - rect.top) / rect.height;
      sheen.style.setProperty('--gx', `${(nx * 100).toFixed(1)}%`);
      sheen.style.setProperty('--gy', `${(ny * 100).toFixed(1)}%`);
    }, { passive: true });

    if (fine.matches) {
      const setX = gsap.quickTo(el, 'x', { duration: .35, ease: 'power3' });
      const setY = gsap.quickTo(el, 'y', { duration: .35, ease: 'power3' });
      const setRotate = gsap.quickTo(el, 'rotation', { duration: .45, ease: 'power3' });

      el.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch') return;
        const rect = el.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / rect.width - .5;
        const ny = (event.clientY - rect.top) / rect.height - .5;
        setX(nx * strength * 1.6);
        setY(ny * strength);
        setRotate(nx * tilt);
      }, { passive: true });

      el.addEventListener('pointerleave', () => {
        setX(0);
        setY(0);
        setRotate(0);
      });
    }

    el.addEventListener('pointerdown', (event) => {
      pressed = true;
      gsap.to(el, { scale: press, duration: .12, ease: 'power2.out', overwrite: 'auto' });

      const rect = el.getBoundingClientRect();
      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.style.left = `${event.clientX - rect.left}px`;
      ripple.style.top = `${event.clientY - rect.top}px`;
      layer.appendChild(ripple);

      gsap.fromTo(ripple,
        { scale: .15, autoAlpha: .65 },
        {
          scale: Math.max(7, (rect.width / 18) * .85),
          autoAlpha: 0,
          duration: .7,
          ease: 'power2.out',
          onComplete: () => ripple.remove()
        }
      );
    });

    const release = () => {
      if (!pressed) return;
      pressed = false;
      gsap.to(el, { scale: 1, duration: .34, ease: 'back.out(2.8)', overwrite: 'auto' });
    };

    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
    el.addEventListener('blur', release);
  };

  /* The secondary link is magnetic too, and draws a coral under-stroke. */
  const flowLink = () => {
    const link = q('.flow-link');
    if (!link) return;

    link.classList.add('is-flow');

    if (fine.matches) {
      const setX = gsap.quickTo(link, 'x', { duration: .35, ease: 'power3' });
      const setY = gsap.quickTo(link, 'y', { duration: .35, ease: 'power3' });

      link.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch') return;
        const rect = link.getBoundingClientRect();
        setX(((event.clientX - rect.left) / rect.width - .5) * 5);
        setY(((event.clientY - rect.top) / rect.height - .5) * 3);
      }, { passive: true });

      link.addEventListener('pointerleave', () => {
        setX(0);
        setY(0);
      });
    }

    link.addEventListener('pointerdown', () => {
      gsap.to(link, { scale: .965, duration: .12, ease: 'power2.out', overwrite: 'auto' });
    });
    ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach((type) => {
      link.addEventListener(type, () => {
        gsap.to(link, { scale: 1, duration: .35, ease: 'back.out(2.8)', overwrite: 'auto' });
      });
    });
  };

  /* The collage reads as a shallow desk: cards tilt in depth, can be picked up, and spring home. */
  const collage = () => {
    const root = q('.collage');
    if (!root) return;

    const shots = qa('.shot', root);
    const cards = shots.map((shot) => {
      const card = q('.shot-card', shot);
      if (!card) return null;
      gsap.set(card, { transformPerspective: 1000, transformOrigin: '50% 55%' });
      return {
        shot,
        card,
        depth: Number(shot.dataset.depth) || 10,
        tiltX: gsap.quickTo(card, 'rotationX', { duration: .55, ease: 'power3' }),
        tiltY: gsap.quickTo(card, 'rotationY', { duration: .55, ease: 'power3' })
      };
    }).filter(Boolean);

    const paintFlecks = (shot, event) => {
      const bounds = root.getBoundingClientRect();
      const x = (event.clientX ?? bounds.left + bounds.width / 2) - bounds.left;
      const y = (event.clientY ?? bounds.top + bounds.height / 2) - bounds.top;
      flecks(root, x, y, ['#d4888c', '#6f4d8e', '#c98b8f'], 7);

      const card = q('.shot-card', shot);
      if (card) {
        gsap.to(card, {
          scale: 1, duration: .6, ease: 'elastic.out(1, .4)', overwrite: 'auto'
        });
      }
    };

    if (fine.matches) {
      let frame = 0;
      let pointerX = 0;
      let pointerY = 0;

      const paintTilt = () => {
        frame = 0;
        const rect = root.getBoundingClientRect();
        const nx = (pointerX - rect.left) / rect.width - .5;
        const ny = (pointerY - rect.top) / rect.height - .5;
        cards.forEach(({ tiltX, tiltY, depth }) => {
          tiltY(nx * (4.5 + depth * .24));
          tiltX(-ny * (3.2 + depth * .15));
        });
      };

      root.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch') return;
        pointerX = event.clientX;
        pointerY = event.clientY;
        if (!frame) frame = window.requestAnimationFrame(paintTilt);
      }, { passive: true });

      root.addEventListener('pointerleave', () => {
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        cards.forEach(({ tiltX, tiltY }) => {
          tiltX(0);
          tiltY(0);
        });
      });
    }

    shots.forEach((shot) => {
      const card = q('.shot-card', shot);
      if (!card) return;

      let drag = null;
      let returning = null;

      const setOffset = (x, y, rotation) => {
        shot.style.setProperty('--drag-x', `${x}px`);
        shot.style.setProperty('--drag-y', `${y}px`);
        shot.style.setProperty('--drag-r', `${rotation}deg`);
      };

      shot.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'touch') {
          gsap.to(card, { scale: .975, duration: .12, ease: 'power2.out', overwrite: 'auto' });
          return;
        }
        if (event.button !== 0 || returning) return;

        drag = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          x: 0,
          y: 0,
          rotation: 0,
          moved: false
        };
        shot.setPointerCapture?.(event.pointerId);
        shot.classList.add('is-picked');
        gsap.to(card, { scale: 1.045, duration: .24, ease: 'power2.out', overwrite: 'auto' });
      });

      shot.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.id) return;

        const x = event.clientX - drag.startX;
        const y = event.clientY - drag.startY;
        if (!drag.moved && Math.hypot(x, y) > 5) drag.moved = true;
        if (!drag.moved) return;

        const velocity = event.clientX - drag.lastX;
        drag.lastX = event.clientX;
        drag.x = x;
        drag.y = y;
        drag.rotation = clamp(velocity * .65, -10, 10);
        setOffset(x, y, drag.rotation);
      });

      const endDrag = (event) => {
        if (!drag || event.pointerId !== drag.id) return;

        const { moved, x, y, rotation } = drag;
        drag = null;
        shot.releasePointerCapture?.(event.pointerId);
        shot.classList.remove('is-picked');

        if (!moved) {
          paintFlecks(shot, event);
          return;
        }

        shot.classList.add('is-returning');
        const proxy = { x, y, rotation };
        returning = gsap.to(proxy, {
          x: 0,
          y: 0,
          rotation: 0,
          duration: 1.05,
          ease: 'elastic.out(1, .45)',
          onUpdate: () => setOffset(proxy.x, proxy.y, proxy.rotation),
          onComplete: () => {
            returning = null;
            shot.classList.remove('is-returning');
            setOffset(0, 0, 0);
          }
        });

        gsap.to(card, { scale: 1, duration: .5, ease: 'back.out(3)', overwrite: 'auto' });
      };

      shot.addEventListener('pointerup', endDrag);
      shot.addEventListener('pointercancel', endDrag);

      shot.addEventListener('pointerup', (event) => {
        if (event.pointerType !== 'touch') return;
        paintFlecks(shot, event);
      });

      shot.addEventListener('pointercancel', (event) => {
        if (event.pointerType !== 'touch') return;
        gsap.to(card, { scale: 1, duration: .3, ease: 'power2.out', overwrite: 'auto' });
      });

      shot.querySelectorAll('img').forEach((image) => {
        image.draggable = false;
      });
    });
  };

  /* A pressed hero leaves a wet ink bloom and a few paper flecks on the page. */
  const heroInk = () => {
    const hero = q('.hero');
    if (!hero) return;

    hero.addEventListener('pointerdown', (event) => {
      if (event.target.closest('a, button, .shot')) return;

      const rect = hero.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const bloom = document.createElement('span');
      bloom.className = 'hero-bloom';
      bloom.setAttribute('aria-hidden', 'true');
      bloom.style.left = `${x}px`;
      bloom.style.top = `${y}px`;
      hero.appendChild(bloom);

      gsap.fromTo(bloom,
        { scale: .25, autoAlpha: .7 },
        {
          scale: 4.6,
          autoAlpha: 0,
          duration: .9,
          ease: 'power2.out',
          onComplete: () => bloom.remove()
        }
      );

      flecks(hero, x, y, ['#d4888c', '#6f4d8e', '#c98b8f'], 5);
    });
  };

  const init = () => {
    const run = (fn) => {
      try { fn(); } catch (error) { /* feedback is optional; never break the page */ }
    };

    run(headline);
    run(() => inkButton(q('.btn-head'), { strength: 3.5, tilt: .8, press: .96 }));
    run(() => inkButton(q('.copy .btn-lg'), { strength: 7, tilt: 1.3, press: .955 }));
    run(() => inkButton(q('.download-line'), { strength: 3, tilt: .45, press: .985 }));
    run(flowLink);
    run(collage);
    run(heroInk);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
