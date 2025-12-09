/**
 * ARGUS Documentation - Main JavaScript
 */

document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  initMobileNav();
  initScrollAnimations();
  initScrollProgress();
  initParallax();
  initFlowAnimation();
  initSecurityRings();
  initTabs();
  initAccordions();
  initCodeCopy();
  initSmoothScroll();
  initCardTilt();
  initParticles();
  initCounterAnimation();
});

/**
 * Navbar scroll behavior
 */
function initNavbar() {
  const navbar = document.getElementById('navbar');
  if (!navbar) return;
  
  let lastScroll = 0;
  
  window.addEventListener('scroll', () => {
    const currentScroll = window.pageYOffset;
    
    if (currentScroll > 50) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
    
    lastScroll = currentScroll;
  });
}

/**
 * Mobile navigation toggle
 */
function initMobileNav() {
  const toggle = document.getElementById('mobileToggle');
  const navLinks = document.getElementById('navLinks');
  
  if (!toggle || !navLinks) return;
  
  toggle.addEventListener('click', () => {
    navLinks.classList.toggle('mobile-open');
    toggle.classList.toggle('active');
  });
}

/**
 * Scroll-triggered animations
 */
function initScrollAnimations() {
  const animatedElements = document.querySelectorAll('.fade-in, .fade-in-left, .fade-in-right, .scale-in, .fade-scale-in');
  
  if (!animatedElements.length) return;
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
      }
    });
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
  });
  
  animatedElements.forEach(el => observer.observe(el));
}

/**
 * Transaction flow animation
 */
function initFlowAnimation() {
  const flowAnimation = document.getElementById('flowAnimation');
  if (!flowAnimation) return;
  
  const steps = flowAnimation.querySelectorAll('.flow-step');
  const detailCards = document.querySelectorAll('.flow-detail-card');
  let currentStep = 0;
  
  function activateStep(index) {
    // Reset all steps
    steps.forEach((step, i) => {
      step.classList.remove('active', 'completed');
      if (i < index) {
        step.classList.add('completed');
      }
    });
    
    // Activate current step
    if (steps[index]) {
      steps[index].classList.add('active');
    }
    
    // Update detail cards
    detailCards.forEach((card, i) => {
      card.classList.toggle('active', i === index);
    });
  }
  
  // Click handler for steps
  steps.forEach((step, index) => {
    step.addEventListener('click', () => {
      currentStep = index;
      activateStep(currentStep);
    });
  });
  
  // Auto-play animation
  setInterval(() => {
    currentStep = (currentStep + 1) % steps.length;
    activateStep(currentStep);
  }, 3000);
  
  // Initialize first step
  activateStep(0);
}

/**
 * Security rings hover effects
 */
function initSecurityRings() {
  const rings = document.getElementById('securityRings');
  if (!rings) return;
  
  const icons = rings.querySelectorAll('.ring-icon');
  
  icons.forEach(icon => {
    icon.addEventListener('mouseenter', () => {
      const layer = icon.dataset.layer;
      // Could trigger tooltip or highlight corresponding section
      icon.style.transform = `rotate(${icon.style.getPropertyValue('--angle')}) translateX(230px) rotate(calc(-1 * ${icon.style.getPropertyValue('--angle')})) scale(1.2)`;
    });
    
    icon.addEventListener('mouseleave', () => {
      icon.style.transform = '';
    });
  });
}

/**
 * Tabs functionality
 */
function initTabs() {
  const tabContainers = document.querySelectorAll('.tabs');
  
  tabContainers.forEach(container => {
    const buttons = container.querySelectorAll('.tab-btn');
    const contents = container.querySelectorAll('.tab-content');
    
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        
        // Update buttons
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        // Update content
        contents.forEach(content => {
          content.classList.toggle('active', content.dataset.tab === target);
        });
      });
    });
  });
}

/**
 * Accordion functionality
 */
function initAccordions() {
  const accordions = document.querySelectorAll('.accordion');
  
  accordions.forEach(accordion => {
    const items = accordion.querySelectorAll('.accordion-item');
    
    items.forEach(item => {
      const header = item.querySelector('.accordion-header');
      
      header.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        
        // Close all items in this accordion
        items.forEach(i => i.classList.remove('open'));
        
        // Toggle current item
        if (!isOpen) {
          item.classList.add('open');
        }
      });
    });
  });
}

/**
 * Code block copy functionality
 */
function initCodeCopy() {
  const copyButtons = document.querySelectorAll('.code-copy');
  
  copyButtons.forEach(btn => {
    btn.addEventListener('click', async () => {
      const codeBlock = btn.closest('.code-block');
      const code = codeBlock.querySelector('code').textContent;
      
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = 'Copied!';
        btn.style.color = 'var(--color-accent)';
        
        setTimeout(() => {
          btn.textContent = 'Copy';
          btn.style.color = '';
        }, 2000);
      } catch (err) {
        console.error('Failed to copy:', err);
      }
    });
  });
}

/**
 * Smooth scroll for anchor links
 */
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function(e) {
      e.preventDefault();
      const target = document.querySelector(this.getAttribute('href'));
      
      if (target) {
        const navHeight = document.getElementById('navbar')?.offsetHeight || 0;
        const targetPosition = target.getBoundingClientRect().top + window.pageYOffset - navHeight - 20;
        
        window.scrollTo({
          top: targetPosition,
          behavior: 'smooth'
        });
      }
    });
  });
}

/**
 * Counter animation for stats
 */
function animateCounter(element, target, duration = 2000) {
  const start = 0;
  const increment = target / (duration / 16);
  let current = start;
  
  const timer = setInterval(() => {
    current += increment;
    if (current >= target) {
      element.textContent = target;
      clearInterval(timer);
    } else {
      element.textContent = Math.floor(current);
    }
  }, 16);
}

/**
 * Lazy load images
 */
function initLazyLoad() {
  const images = document.querySelectorAll('img[data-src]');
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const img = entry.target;
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
        observer.unobserve(img);
      }
    });
  });
  
  images.forEach(img => observer.observe(img));
}

/**
 * Search functionality
 */
function initSearch() {
  const searchInput = document.querySelector('.search-input');
  if (!searchInput) return;
  
  searchInput.addEventListener('input', debounce((e) => {
    const query = e.target.value.toLowerCase();
    // Implement search logic here
    console.log('Searching for:', query);
  }, 300));
}

/**
 * Debounce utility
 */
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Theme toggle (if needed)
 */
function toggleTheme() {
  document.body.classList.toggle('light-theme');
  localStorage.setItem('theme', document.body.classList.contains('light-theme') ? 'light' : 'dark');
}

// Export functions for use in other scripts
window.ARGUS = {
  animateCounter,
  toggleTheme,
  debounce
};

/**
 * Scroll progress indicator
 */
function initScrollProgress() {
  // Create progress bar if it doesn't exist
  if (!document.querySelector('.scroll-progress')) {
    const progressContainer = document.createElement('div');
    progressContainer.className = 'scroll-progress';
    progressContainer.innerHTML = '<div class="scroll-progress-bar"></div>';
    document.body.prepend(progressContainer);
  }
  
  const progressBar = document.querySelector('.scroll-progress-bar');
  if (!progressBar) return;
  
  window.addEventListener('scroll', () => {
    const scrollTop = window.pageYOffset;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const scrollPercent = (scrollTop / docHeight) * 100;
    progressBar.style.width = scrollPercent + '%';
  });
}

/**
 * Parallax scrolling effects
 */
function initParallax() {
  const parallaxElements = document.querySelectorAll('.hero-bg, .orb');
  if (!parallaxElements.length) return;
  
  window.addEventListener('scroll', () => {
    const scrollY = window.pageYOffset;
    
    parallaxElements.forEach(el => {
      const speed = el.dataset.parallaxSpeed || 0.5;
      el.style.transform = `translateY(${scrollY * speed}px)`;
    });
  });
}

/**
 * 3D Card tilt effect
 */
function initCardTilt() {
  const cards = document.querySelectorAll('.card, .layer-item, .problem-card, .wallet-card');
  
  cards.forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      
      const rotateX = (y - centerY) / 20;
      const rotateY = (centerX - x) / 20;
      
      card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateZ(10px)`;
    });
    
    card.addEventListener('mouseleave', () => {
      card.style.transform = '';
    });
  });
}

/**
 * Floating particles background
 */
function initParticles() {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  
  // Create particles container
  const particlesContainer = document.createElement('div');
  particlesContainer.className = 'particles-bg';
  hero.appendChild(particlesContainer);
  
  // Create particles
  for (let i = 0; i < 30; i++) {
    const particle = document.createElement('div');
    particle.className = 'particle';
    particle.style.left = Math.random() * 100 + '%';
    particle.style.animationDelay = Math.random() * 15 + 's';
    particle.style.animationDuration = (15 + Math.random() * 10) + 's';
    particle.style.opacity = 0.1 + Math.random() * 0.3;
    particle.style.width = (2 + Math.random() * 4) + 'px';
    particle.style.height = particle.style.width;
    particlesContainer.appendChild(particle);
  }
}

/**
 * Animated counter for statistics
 */
function initCounterAnimation() {
  const stats = document.querySelectorAll('.stat-value');
  if (!stats.length) return;
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const target = entry.target;
        const finalValue = target.textContent;
        
        // Handle different formats
        if (finalValue.includes('/')) {
          // Ratio format like "2/2"
          animateRatio(target, finalValue);
        } else if (finalValue.includes('%')) {
          // Percentage format
          animatePercentage(target, parseInt(finalValue));
        } else if (!isNaN(parseInt(finalValue))) {
          // Plain number
          animateNumber(target, parseInt(finalValue));
        }
        
        observer.unobserve(target);
      }
    });
  }, { threshold: 0.5 });
  
  stats.forEach(stat => observer.observe(stat));
}

function animateNumber(element, target, duration = 1500) {
  let current = 0;
  const increment = target / (duration / 16);
  const timer = setInterval(() => {
    current += increment;
    if (current >= target) {
      element.textContent = target;
      clearInterval(timer);
    } else {
      element.textContent = Math.floor(current);
    }
  }, 16);
}

function animatePercentage(element, target, duration = 1500) {
  let current = 0;
  const increment = target / (duration / 16);
  const timer = setInterval(() => {
    current += increment;
    if (current >= target) {
      element.textContent = target + '%';
      clearInterval(timer);
    } else {
      element.textContent = Math.floor(current) + '%';
    }
  }, 16);
}

function animateRatio(element, finalValue) {
  const [num, denom] = finalValue.split('/');
  let current = 0;
  const target = parseInt(num);
  const duration = 1000;
  const increment = target / (duration / 16);
  
  const timer = setInterval(() => {
    current += increment;
    if (current >= target) {
      element.textContent = finalValue;
      clearInterval(timer);
    } else {
      element.textContent = Math.floor(current) + '/' + denom;
    }
  }, 16);
}

/**
 * Interactive layer highlights
 */
function initLayerHighlights() {
  const layers = document.querySelectorAll('.layer-item');
  
  layers.forEach(layer => {
    layer.addEventListener('mouseenter', () => {
      layer.querySelector('.layer-visual')?.classList.add('active');
    });
    
    layer.addEventListener('mouseleave', () => {
      layer.querySelector('.layer-visual')?.classList.remove('active');
    });
  });
}

/**
 * Magnetic button effect
 */
function initMagneticButtons() {
  const buttons = document.querySelectorAll('.btn-primary, .btn-lg');
  
  buttons.forEach(btn => {
    btn.addEventListener('mousemove', (e) => {
      const rect = btn.getBoundingClientRect();
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      
      btn.style.transform = `translate(${x * 0.1}px, ${y * 0.1}px)`;
    });
    
    btn.addEventListener('mouseleave', () => {
      btn.style.transform = '';
    });
  });
}
