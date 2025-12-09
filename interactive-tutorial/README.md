# GeoArgus Interactive Tutorial

An interactive, step-by-step tutorial that teaches users how to use the GeoArgus extension.

## Overview

This tutorial provides a simulated version of the GeoArgus extension that allows users to learn how to:

- Unlock and access their wallet
- View their portfolio and token balances
- Send and receive crypto
- Use the token swap feature
- Configure security layers (Geo, Voice, Mobile 2FA, USB, Bluetooth, Biometric)
- Access wallet settings

## Features

- **Left Panel**: Step-by-step explanations with descriptions, tips, and bullet points
- **Right Panel**: Interactive simulation of the GeoArgus extension
- **Animated Guides**: Arrows, highlights, and click indicators to guide users
- **Fake Data**: All balances, transactions, and actions are simulated
- **Responsive Design**: Works on desktop and tablet devices

## How to Run

Simply open `index.html` in a web browser. No build step required!

```bash
# Option 1: Direct file access
# Just double-click index.html

# Option 2: Using a local server (recommended for development)
npx serve .
# or
python -m http.server 8000
```

## File Structure

```
interactive-tutorial/
├── index.html              # Main HTML file
├── README.md               # This file
├── css/
│   ├── tutorial.css        # Main tutorial styles
│   ├── extension-mock.css  # Extension UI simulation styles
│   └── animations.css      # Animation keyframes and utilities
├── js/
│   ├── tutorial.js         # Main tutorial controller
│   ├── tutorial-steps.js   # Step content configuration
│   ├── extension-states.js # Extension UI state templates
│   └── animations.js       # Animation utility functions
└── assets/
    └── logo.png           # Logo placeholder
```

## Customization

### Adding/Editing Steps

Edit `js/tutorial-steps.js` to modify the tutorial content:

```javascript
{
    id: 'step-id',
    title: 'Step <span class="highlight">Title</span>',
    subtitle: 'Step subtitle',
    description: '<p>HTML description...</p>',
    list: ['Bullet point 1', 'Bullet point 2'],
    tip: {
        title: '💡 Tip Title',
        text: 'Tip content'
    },
    extensionState: 'dashboard', // Which extension view to show
    highlight: { 
        selector: '.ext-balance', 
        label: 'Description' 
    },
    arrow: { 
        target: '.ext-action-btn', 
        direction: 'down' 
    }
}
```

### Adding Extension States

Edit `js/extension-states.js` to add new extension UI states:

```javascript
EXTENSION_STATES['new-state'] = `
    <div class="ext-container">
        <!-- Your HTML here -->
    </div>
`;
```

## Important Notes

⚠️ **This is completely separate from the main extension code!**

- No real wallet functionality
- No real transactions
- All data is fake/simulated
- Safe for public deployment

## Browser Support

- Chrome 80+
- Firefox 75+
- Safari 13+
- Edge 80+

## License

Part of the GeoArgus project.
