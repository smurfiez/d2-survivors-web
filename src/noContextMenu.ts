// The browser's own right-click menu never opens on the game's or website's pages: a right-click belongs to whatever
// sits under the cursor (D2's belt, skills, items and menus), and an unclaimed one does nothing rather than taking the
// keyboard and the lifts of held keys. Capturing, so a handler that stops bubbling still cannot let the menu through;
// the event itself still reaches the elements' own handlers.
export function installNoContextMenu(target: EventTarget = window) {
  target.addEventListener('contextmenu', (event) => event.preventDefault(), true);
}
