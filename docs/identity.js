const Identity = {
  // For messages speaking in the first person
  appOwner: 'Penpa (chinstrap45 fork)',
  // For dismissing popups
  okButtonText: 'OK',
  // Titles specific to popup types
  errorTitle: 'That didn’t work',
  infoTitle: 'Good to know',

  solveTitle: undefined,
  solveDefaultMessage: 'Congratulations 🙂', // Default - Congratulations 🙂
  solveOKButtonText: 'Hurray!',

  incorrectMessage: 'Keep trying.',

  // Usage Button Amendments
  addUsageButtons: {
    // "Submission Rules for GMPuzzles": "https://tinyurl.com/GMPuzzlesFormatting"
  }
};

(function () {
  const usageButtons = document.getElementById('usageButtons')
  for (const buttonName in Identity.addUsageButtons) {
    const button = document.createElement('a')
    button.setAttribute('href', Identity.addUsageButtons[buttonName])
    button.setAttribute('target', '_blank')
    button.classList.add('button')
    button.textContent = buttonName
    usageButtons.appendChild(button)
  }
})()
