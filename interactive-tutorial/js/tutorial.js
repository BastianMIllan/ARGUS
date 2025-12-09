// GeoArgus Interactive Tutorial - Main Controller

class TutorialController {
    constructor() {
        this.currentStep = 0;
        this.totalSteps = TUTORIAL_STEPS.length;
        
        // DOM Elements
        this.progressFill = document.getElementById('progressFill');
        this.progressText = document.getElementById('progressText');
        this.tutorialContent = document.getElementById('tutorialContent');
        this.extensionContainer = document.getElementById('extensionContainer');
        this.highlightOverlay = document.getElementById('highlightOverlay');
        this.arrowIndicator = document.getElementById('arrowIndicator');
        this.clickIndicator = document.getElementById('clickIndicator');
        this.confettiContainer = document.getElementById('confettiContainer');
        this.btnBack = document.getElementById('btnBack');
        this.btnNext = document.getElementById('btnNext');
        
        this.init();
    }

    init() {
        // Bind navigation buttons
        this.btnBack.addEventListener('click', () => this.prevStep());
        this.btnNext.addEventListener('click', () => this.nextStep());

        // Keyboard navigation
        document.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'Enter') this.nextStep();
            if (e.key === 'ArrowLeft') this.prevStep();
        });

        // Load first step
        this.loadStep(0);

        // Handle extension clicks (simulated interactions)
        this.extensionContainer.addEventListener('click', (e) => this.handleExtensionClick(e));
    }

    loadStep(stepIndex) {
        if (stepIndex < 0 || stepIndex >= this.totalSteps) return;

        this.currentStep = stepIndex;
        const step = TUTORIAL_STEPS[stepIndex];

        // Update progress
        this.updateProgress();

        // Update tutorial content
        this.updateTutorialContent(step);

        // Update extension state
        this.updateExtensionState(step);

        // Update navigation buttons
        this.updateNavigation(step);

        // Handle highlights and arrows after a short delay (for DOM to render)
        setTimeout(() => {
            this.updateHighlights(step);
        }, 100);

        // Celebrate on final step
        if (step.isFinal) {
            setTimeout(() => {
                AnimationUtils.createConfetti(this.confettiContainer, 80);
            }, 500);
        }
    }

    updateProgress() {
        const progress = ((this.currentStep + 1) / this.totalSteps) * 100;
        this.progressFill.style.width = `${progress}%`;
        this.progressText.textContent = `Step ${this.currentStep + 1} of ${this.totalSteps}`;
    }

    updateTutorialContent(step) {
        let html = `
            <h1 class="step-title slide-in-left">${step.title}</h1>
            <p class="step-subtitle slide-in-left delay-100">${step.subtitle}</p>
        `;

        if (step.description) {
            html += `<div class="step-description slide-in-left delay-200">${step.description}</div>`;
        }

        if (step.list && step.list.length > 0) {
            html += `<ul class="step-list stagger-children">`;
            step.list.forEach(item => {
                html += `<li>${item}</li>`;
            });
            html += `</ul>`;
        }

        if (step.tip) {
            html += `
                <div class="step-tip slide-in-up delay-300">
                    <div class="step-tip-title">${step.tip.title}</div>
                    <p class="step-tip-text">${step.tip.text}</p>
                </div>
            `;
        }

        this.tutorialContent.innerHTML = html;

        // Trigger animations
        requestAnimationFrame(() => {
            const staggerContainer = this.tutorialContent.querySelector('.stagger-children');
            if (staggerContainer) {
                AnimationUtils.staggerChildren(staggerContainer, 80);
            }
        });
    }

    updateExtensionState(step) {
        const stateHtml = EXTENSION_STATES[step.extensionState] || EXTENSION_STATES['dashboard'];
        this.extensionContainer.innerHTML = stateHtml;
        
        // Animate the extension container
        AnimationUtils.fadeIn(this.extensionContainer, 300);
    }

    updateHighlights(step) {
        // Reset all indicators
        this.highlightOverlay.classList.remove('active');
        this.arrowIndicator.classList.remove('active');
        this.clickIndicator.classList.remove('active');

        // Apply highlight if specified
        if (step.highlight) {
            const target = this.extensionContainer.querySelector(step.highlight.selector);
            if (target) {
                AnimationUtils.positionHighlight(this.highlightOverlay, target);
                this.highlightOverlay.classList.add('active');

                // Add click indicator for interactive elements
                if (target.classList.contains('ext-clickable') || target.tagName === 'BUTTON' || target.tagName === 'INPUT') {
                    AnimationUtils.positionClickIndicator(this.clickIndicator, target);
                    this.clickIndicator.classList.add('active');
                }
            }
        }

        // Apply arrow if specified
        if (step.arrow) {
            const target = this.extensionContainer.querySelector(step.arrow.target);
            if (target) {
                AnimationUtils.positionArrow(this.arrowIndicator, target, step.arrow.direction || 'down');
                this.arrowIndicator.classList.add('active');
            }
        }
    }

    updateNavigation(step) {
        // Back button
        this.btnBack.disabled = this.currentStep === 0;

        // Next button
        if (step.isFinal) {
            this.btnNext.innerHTML = `
                Finish Tutorial
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M20 6L9 17l-5-5"/>
                </svg>
            `;
            this.btnNext.classList.add('complete');
        } else {
            this.btnNext.innerHTML = `
                Next
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M5 12h14M12 5l7 7-7 7"/>
                </svg>
            `;
            this.btnNext.classList.remove('complete');
        }
    }

    nextStep() {
        if (this.currentStep < this.totalSteps - 1) {
            this.loadStep(this.currentStep + 1);
        } else {
            // Tutorial complete - could redirect or show completion modal
            this.showCompletionMessage();
        }
    }

    prevStep() {
        if (this.currentStep > 0) {
            this.loadStep(this.currentStep - 1);
        }
    }

    handleExtensionClick(event) {
        const clickable = event.target.closest('.ext-clickable');
        if (!clickable) return;

        // Create ripple effect
        AnimationUtils.createRipple(event, clickable);

        const action = clickable.dataset.action;
        
        // Handle different actions
        switch (action) {
            case 'unlock':
                // Simulate unlock - advance to dashboard
                this.simulateTransition(() => {
                    this.loadStepByState('dashboard');
                });
                break;
            case 'send':
                this.simulateTransition(() => {
                    this.loadStepByState('send');
                });
                break;
            case 'swap':
                this.simulateTransition(() => {
                    this.loadStepByState('swap');
                });
                break;
            case 'settings':
                this.simulateTransition(() => {
                    this.loadStepByState('settings');
                });
                break;
            case 'security-layers':
            case 'vault-settings':
                this.simulateTransition(() => {
                    this.loadStepByState('security-layers');
                });
                break;
            case 'back':
                this.simulateTransition(() => {
                    this.loadStepByState('dashboard-vault');
                });
                break;
            default:
                // Just highlight the element for demo
                AnimationUtils.highlightElement(clickable);
        }
    }

    loadStepByState(stateName) {
        // Find step that matches this state
        const stepIndex = TUTORIAL_STEPS.findIndex(s => s.extensionState === stateName);
        if (stepIndex !== -1) {
            this.loadStep(stepIndex);
        } else {
            // Just update extension state without changing step
            const step = TUTORIAL_STEPS[this.currentStep];
            step.extensionState = stateName;
            this.updateExtensionState(step);
            this.updateHighlights(step);
        }
    }

    simulateTransition(callback) {
        // Add loading/transition effect
        this.extensionContainer.style.opacity = '0.5';
        this.extensionContainer.style.transform = 'scale(0.98)';
        
        setTimeout(() => {
            callback();
            this.extensionContainer.style.opacity = '1';
            this.extensionContainer.style.transform = 'scale(1)';
        }, 200);
    }

    showCompletionMessage() {
        // Could open external link or show modal
        const modal = document.createElement('div');
        modal.style.cssText = `
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
            animation: fadeIn 0.3s ease;
        `;
        
        modal.innerHTML = `
            <div style="
                background: #1a1a1f;
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 24px;
                padding: 40px;
                max-width: 400px;
                text-align: center;
                animation: scaleIn 0.4s ease;
            ">
                <div style="
                    width: 80px;
                    height: 80px;
                    background: rgba(16, 185, 129, 0.2);
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 24px;
                ">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="3">
                        <path d="M20 6L9 17l-5-5"/>
                    </svg>
                </div>
                <h2 style="font-size: 24px; font-weight: 700; margin-bottom: 12px; color: #fff;">
                    Tutorial Complete! 🎉
                </h2>
                <p style="color: rgba(255, 255, 255, 0.6); margin-bottom: 24px; line-height: 1.6;">
                    You're now ready to use GeoArgus. Download the extension and start protecting your crypto assets.
                </p>
                <div style="display: flex; gap: 12px;">
                    <button onclick="this.closest('div').parentElement.remove()" style="
                        flex: 1;
                        padding: 14px 24px;
                        background: rgba(255, 255, 255, 0.05);
                        border: 1px solid rgba(255, 255, 255, 0.15);
                        border-radius: 12px;
                        color: #fff;
                        font-size: 14px;
                        font-weight: 600;
                        cursor: pointer;
                    ">Restart Tutorial</button>
                    <a href="https://chrome.google.com/webstore" target="_blank" style="
                        flex: 1;
                        padding: 14px 24px;
                        background: linear-gradient(90deg, #10b981, #059669);
                        border: none;
                        border-radius: 12px;
                        color: #fff;
                        font-size: 14px;
                        font-weight: 600;
                        cursor: pointer;
                        text-decoration: none;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    ">Get Extension</a>
                </div>
            </div>
        `;

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });

        document.body.appendChild(modal);

        // More confetti!
        AnimationUtils.createConfetti(this.confettiContainer, 100);
    }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.tutorial = new TutorialController();
});
