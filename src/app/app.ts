import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App {
  constructor() {
    // Sécurité : force l'affichage « téléphone » (largeur réelle de l'écran, pas 980 px réduits)
    // même si la ligne viewport de index.html est absente ou écrasée.
    const contenu = 'width=device-width, initial-scale=1, viewport-fit=cover';
    document.head.querySelectorAll('meta[name="viewport"]').forEach((m) => m.remove());
    const meta = document.createElement('meta');
    meta.name = 'viewport';
    meta.content = contenu;
    document.head.appendChild(meta);
  }
}
