// Scoot Rush website: the mobile menu, reveals on scroll, the hero art drifting and the trailer (the LCD speedometer
// is assets/speedo.js). Everything degrades to a readable static page without JavaScript.
(function () {
  "use strict";
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- mobile menu ----------
  var menuBtn = document.querySelector(".menu-btn");
  var menu = document.getElementById("nav");
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () {
      var open = menu.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
    });
  }

  // ---------- reveal on scroll ----------
  var items = document.querySelectorAll(".reveal");
  if (!reduce && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add("in"); });
  }

  // ---------- hero art drifts a little with the scroll ----------
  var art = document.querySelector(".hero-art img");
  if (art && !reduce) {
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var y = Math.min(window.scrollY, 900);
        art.style.transform = "scale(1.06) translateY(" + (y * 0.12).toFixed(1) + "px)";
        ticking = false;
      });
    }, { passive: true });
  }

  // ---------- trailer: plays muted only while on screen; reduced motion shows the poster and a play button ----------
  var video = document.getElementById("trailer");
  var toggle = document.querySelector(".trailer-toggle");
  if (video && toggle) {
    var userPaused = reduce;
    var label = function () {
      var paused = video.paused;
      toggle.setAttribute("aria-pressed", paused ? "true" : "false");
      toggle.textContent = paused ? "Play" : "Pause";
    };
    toggle.hidden = false;
    toggle.addEventListener("click", function () {
      if (video.paused) { userPaused = false; video.play().catch(function () {}); }
      else { userPaused = true; video.pause(); }
    });
    var sound = document.querySelector(".trailer-sound");
    if (sound) {
      sound.hidden = false;
      sound.addEventListener("click", function () {
        video.muted = !video.muted;
        sound.textContent = video.muted ? "Sound on" : "Sound off";
        sound.setAttribute("aria-pressed", video.muted ? "false" : "true");
        if (!video.muted && video.paused) { userPaused = false; video.play().catch(function () {}); }
      });
    }
    video.addEventListener("play", label);
    video.addEventListener("pause", label);
    label();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting && !userPaused) video.play().catch(function () {});
          else if (!e.isIntersecting && !video.paused) video.pause();
        });
      }, { threshold: 0.35 }).observe(video);
    } else if (!reduce) {
      video.play().catch(function () {});
    }
  }

  var y = document.getElementById("year");
  if (y) y.textContent = String(new Date().getFullYear());
})();
