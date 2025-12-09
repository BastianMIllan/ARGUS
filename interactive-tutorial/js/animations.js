// Animation Utilities for Tutorial

const AnimationUtils = {
    // Create confetti explosion
    createConfetti(container, count = 50) {
        const colors = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#ffffff'];
        
        for (let i = 0; i < count; i++) {
            const confetti = document.createElement('div');
            confetti.className = 'confetti';
            confetti.style.cssText = `
                left: ${Math.random() * 100}%;
                background: ${colors[Math.floor(Math.random() * colors.length)]};
                width: ${Math.random() * 10 + 5}px;
                height: ${Math.random() * 10 + 5}px;
                border-radius: ${Math.random() > 0.5 ? '50%' : '0'};
                animation-delay: ${Math.random() * 0.5}s;
                animation-duration: ${Math.random() * 2 + 2}s;
            `;
            container.appendChild(confetti);
            
            // Remove after animation
            setTimeout(() => confetti.remove(), 4000);
        }
    },

    // Highlight an element with a pulsing border
    highlightElement(element, options = {}) {
        const {
            color = '#10b981',
            duration = 2000,
            pulseCount = 3
        } = options;

        element.style.transition = 'box-shadow 0.3s ease';
        let count = 0;

        const pulse = () => {
            if (count >= pulseCount * 2) {
                element.style.boxShadow = '';
                return;
            }

            element.style.boxShadow = count % 2 === 0 
                ? `0 0 0 4px ${color}40, 0 0 20px ${color}40`
                : '';
            
            count++;
            setTimeout(pulse, duration / (pulseCount * 2));
        };

        pulse();
    },

    // Animate typing effect
    typeText(element, text, speed = 50) {
        return new Promise(resolve => {
            element.textContent = '';
            let i = 0;

            const type = () => {
                if (i < text.length) {
                    element.textContent += text.charAt(i);
                    i++;
                    setTimeout(type, speed);
                } else {
                    resolve();
                }
            };

            type();
        });
    },

    // Animate number counting
    countUp(element, start, end, duration = 1000, prefix = '', suffix = '') {
        const startTime = performance.now();
        const diff = end - start;

        const update = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const easeProgress = 1 - Math.pow(1 - progress, 3); // Ease out cubic
            const current = start + (diff * easeProgress);

            element.textContent = prefix + current.toFixed(2) + suffix;

            if (progress < 1) {
                requestAnimationFrame(update);
            }
        };

        requestAnimationFrame(update);
    },

    // Create ripple effect on click
    createRipple(event, element) {
        const ripple = document.createElement('span');
        const rect = element.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height);
        const x = event.clientX - rect.left - size / 2;
        const y = event.clientY - rect.top - size / 2;

        ripple.style.cssText = `
            position: absolute;
            width: ${size}px;
            height: ${size}px;
            left: ${x}px;
            top: ${y}px;
            background: rgba(255, 255, 255, 0.3);
            border-radius: 50%;
            transform: scale(0);
            animation: ripple 0.6s ease-out;
            pointer-events: none;
        `;

        element.style.position = 'relative';
        element.style.overflow = 'hidden';
        element.appendChild(ripple);

        setTimeout(() => ripple.remove(), 600);
    },

    // Shake element
    shake(element) {
        element.classList.add('shake');
        setTimeout(() => element.classList.remove('shake'), 500);
    },

    // Slide in animation
    slideIn(element, direction = 'left', duration = 500) {
        const directions = {
            left: { from: '-30px', prop: 'translateX' },
            right: { from: '30px', prop: 'translateX' },
            up: { from: '30px', prop: 'translateY' },
            down: { from: '-30px', prop: 'translateY' }
        };

        const { from, prop } = directions[direction];

        element.style.opacity = '0';
        element.style.transform = `${prop}(${from})`;
        element.style.transition = `opacity ${duration}ms ease, transform ${duration}ms ease`;

        requestAnimationFrame(() => {
            element.style.opacity = '1';
            element.style.transform = `${prop}(0)`;
        });
    },

    // Scale in animation
    scaleIn(element, duration = 400) {
        element.style.opacity = '0';
        element.style.transform = 'scale(0.9)';
        element.style.transition = `opacity ${duration}ms ease, transform ${duration}ms ease`;

        requestAnimationFrame(() => {
            element.style.opacity = '1';
            element.style.transform = 'scale(1)';
        });
    },

    // Fade in animation
    fadeIn(element, duration = 500) {
        element.style.opacity = '0';
        element.style.transition = `opacity ${duration}ms ease`;

        requestAnimationFrame(() => {
            element.style.opacity = '1';
        });
    },

    // Stagger children animation
    staggerChildren(parent, delay = 100) {
        const children = parent.children;
        Array.from(children).forEach((child, index) => {
            child.style.opacity = '0';
            child.style.transform = 'translateY(20px)';
            child.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
            child.style.transitionDelay = `${index * delay}ms`;

            requestAnimationFrame(() => {
                child.style.opacity = '1';
                child.style.transform = 'translateY(0)';
            });
        });
    },

    // Draw SVG path
    drawPath(pathElement, duration = 1000) {
        const length = pathElement.getTotalLength();
        
        pathElement.style.strokeDasharray = length;
        pathElement.style.strokeDashoffset = length;
        pathElement.style.transition = `stroke-dashoffset ${duration}ms ease`;

        requestAnimationFrame(() => {
            pathElement.style.strokeDashoffset = '0';
        });
    },

    // Position arrow indicator
    positionArrow(arrowElement, targetElement, direction = 'down') {
        if (!targetElement) return;

        const rect = targetElement.getBoundingClientRect();
        const wrapperRect = arrowElement.parentElement.getBoundingClientRect();

        const positions = {
            down: {
                left: rect.left - wrapperRect.left + rect.width / 2 - 20,
                top: rect.top - wrapperRect.top - 60
            },
            up: {
                left: rect.left - wrapperRect.left + rect.width / 2 - 20,
                top: rect.bottom - wrapperRect.top + 10
            },
            left: {
                left: rect.right - wrapperRect.left + 10,
                top: rect.top - wrapperRect.top + rect.height / 2 - 20
            },
            right: {
                left: rect.left - wrapperRect.left - 60,
                top: rect.top - wrapperRect.top + rect.height / 2 - 20
            }
        };

        const pos = positions[direction];
        arrowElement.style.left = `${pos.left}px`;
        arrowElement.style.top = `${pos.top}px`;
        
        // Rotate arrow based on direction
        const rotations = { down: 0, up: 180, left: 90, right: -90 };
        arrowElement.querySelector('svg').style.transform = `rotate(${rotations[direction]}deg)`;
    },

    // Position highlight overlay
    positionHighlight(overlayElement, targetElement, padding = 8) {
        if (!targetElement) return;

        const rect = targetElement.getBoundingClientRect();
        const wrapperRect = overlayElement.parentElement.getBoundingClientRect();

        overlayElement.style.left = `${rect.left - wrapperRect.left - padding}px`;
        overlayElement.style.top = `${rect.top - wrapperRect.top - padding}px`;
        overlayElement.style.width = `${rect.width + padding * 2}px`;
        overlayElement.style.height = `${rect.height + padding * 2}px`;
    },

    // Position click indicator
    positionClickIndicator(indicatorElement, targetElement) {
        if (!targetElement) return;

        const rect = targetElement.getBoundingClientRect();
        const wrapperRect = indicatorElement.parentElement.getBoundingClientRect();

        indicatorElement.style.left = `${rect.left - wrapperRect.left + rect.width / 2 - 20}px`;
        indicatorElement.style.top = `${rect.top - wrapperRect.top + rect.height / 2 - 20}px`;
    }
};

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AnimationUtils };
}
