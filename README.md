# Five Block Timer

Five Block Timer is a flexible and customizable web-based timer application designed to help users manage their time effectively. It allows for the creation of up to five distinct time blocks, making it ideal for various timing needs such as conference talks, exams, or productivity sessions.

[Five Block Timer Online](https://yohasebe.github.io/five-block-timer/)

![Five Block Timer Screenshot (normal mode)](./assets/img/screenshot-1.png)

![Five Block Timer Screenshot (fullscreen mode)](./assets/img/screenshot-2.png)

## Features

- Visual **progress bar** with section markers
- Customizable **time blocks** with individual **labels** and **colors**
- Blocks in a **column beside the timer** on wide screens, and a single-column layout for mobile devices
- **Fullscreen mode** for better visibility
- **Keyboard shortcuts** for easy control
- Beautiful **SVG-based** timer display
- **Before start** block that counts down to the program's 00:00
- Swap between **elapsed** and **time left** displays
- **Bell notifications** at the end of each block (off or 1 to 4 rings)
- **Overtime** count after the program ends
- One to four program blocks that can be **dragged to reorder, removed, and added back**
- Settings are **saved in the browser** and restored on the next visit

## Usage

**Setting up**

1. Set the duration for each time block using the settings panel.
2. Customize labels and colors for each section as needed.
3. Choose the end bell of each block (Off, or 1 to 4 rings); click "Preview" to hear it.
4. Drag a block by its grip, or use its arrow buttons, to move it earlier or later; × removes it. "Add block" brings a removed block back with its settings.
5. Drag a handle on the progress bar to change block lengths. A handle between two blocks moves time from one to the other; the handles at the start and end of the bar lengthen or shorten "Before start" and the last block. A focused handle also moves with the Left / Right arrow keys (one minute with Shift).
6. "Undo" reverts the last move, removal, addition, time split, or "Restore defaults".
7. Choose the layout at the top right: "Blocks left" puts the blocks in a column beside the timer, "Blocks below" puts them in a row under it, and "Auto" uses "Blocks left" on wide windows.

**Using the Timer**

1. Click the "Start" button or press the spacebar to begin the timer.
2. Use the "Stop", "Reset", and "Resume" buttons as needed during timing.
3. Toggle the visibility of the sub-timer and swap between main and sub-timer displays using the provided buttons.

### Keyboard Shortcut

- **Spacebar**: Acts as a multi-function key
  - When the timer is not running: Starts the timer
  - When the timer is running: Stops the timer
  - When the timer is stopped: Resumes the timer
  - When the timer has finished (counting overtime): Resets the timer
- **Enter**: Toggles fullscreen mode
- **Up / Down arrows** (in a time field): Adjust the time by one second (one minute with Shift)

Note: The Spacebar and Enter shortcuts do not work while focus is on a settings field or a link; those keep their usual behavior

## Installation

No installation is required. Simply access the [Five Block Timer](https://yohasebe.github.io/five-block-timer/) online to use the application.

## License

This project is open source and available under the [MIT License](LICENSE).

## Credits

- Timer icon: [SVG Repo](https://www.svgrepo.com/svg/407626/timer-clock) (MIT License)
- Bell sound: [Pixabay](https://pixabay.com/sound-effects/bell-98033/) (Pixabay License)
- Beep sound: [Pixabay](https://pixabay.com/sound-effects/start-13691/) (Pixabay License)

## Author

Yoichiro HASEBE [yohasebe@gmail.com]
