# Vidro

Um visual de vidro para o **GNOME 48**: barra e dock transparentes, painéis próprios e janelas que seguem a cor de realce do sistema.

![Janelas transparentes com pastas e contorno na cor do sistema](fotos/janelas.png)

*[English summary below](#english).*

## O que ele traz

| Parte | O que faz |
|---|---|
| **Painéis** | Controles, Wi-Fi, som, bateria, previsão do tempo, notificações e "Hoje" (relógios mundiais, agenda, tarefas, temporizador e calendário) |
| **Tema** | Barra e dock transparentes, menus em vidro cinza |
| **Dock** | Os ícones crescem perto do mouse; parar num aplicativo aberto mostra as janelas dele |
| **Ícones** | [Kora](https://github.com/bikass/kora), com as pastas na cor de realce |
| **Janelas** | Fundo translúcido, contorno e botões na cor de realce, nos aplicativos GTK 4 |

| Controles | Hoje | Tempo |
|---|---|---|
| ![Painel Controles](fotos/controles.png) | ![Painel Hoje](fotos/hoje.png) | ![Painel do tempo](fotos/tempo.png) |

Troque a cor em Configurações → Aparência e tudo acompanha:

![As mesmas janelas em verde e em laranja](fotos/cores.png)

![Ícones do dock crescendo perto do mouse](fotos/dock.png)

## Antes de instalar

- **GNOME 48.** Testado no Debian 13, com Wayland. Em outra versão, a extensão não liga.
- Programas: `git`, `python3` e `dconf` (no Debian e no Ubuntu, `sudo apt install git python3 dconf-cli`).
- A interface está só em português.

O Vidro funciona sozinho, mas fica completo com estas extensões:

| Extensão | Para quê |
|---|---|
| [User Themes](https://extensions.gnome.org/extension/19/user-themes/) | Aplicar o tema da barra |
| [Dash to Dock](https://extensions.gnome.org/extension/307/dash-to-dock/) | Ter o dock |
| [Blur my Shell](https://extensions.gnome.org/extension/3193/blur-my-shell/) | Desfoque atrás das janelas |
| [Status Tray](https://github.com/keithvassallomt/status-tray) | Aplicativos em segundo plano nos Controles |

## Instalar

```bash
git clone https://github.com/Luiz-Felipe-1/vidro-gnome
cd vidro-gnome
./instalar.sh
```

Depois, saia da sessão e entre de novo. Não use `sudo`: tudo fica na sua pasta pessoal.

Só algumas partes:

```bash
./instalar.sh paineis tema
```

As partes são `paineis`, `tema`, `icones` e `janelas`. Para mudar a transparência das janelas, de 40 (mais transparente) a 95:

```bash
./ferramentas/janelas.sh 60
```

Acrescente `--simples` para ficar sem o contorno e os botões coloridos.

## Desfazer

```bash
./desinstalar.sh
```

O instalador guarda os valores que muda em `~/.local/share/vidro` e o desinstalador os devolve. As preferências dos painéis ficam em `~/.config/vidro`; apague a pasta se não quiser mais.

## Privacidade

Sem conta, telemetria ou anúncio. O Vidro só usa a internet para:

- **Previsão do tempo:** a cada 30 minutos, envia ao MET Norway a coordenada do lugar que você escolheu, arredondada para cerca de 1 km. O padrão é São Paulo. A posição do computador não é usada.
- **Busca de lugar:** o texto digitado vai ao OpenStreetMap, só quando você tecla Enter.
- **Ícones:** o instalador baixa o Kora do GitHub, numa versão fixa.

## Limites conhecidos

- Navegadores e aplicativos Electron desenham a própria janela e continuam opacos.
- Com o [Aura Glass](https://github.com/DevWebeloper/aura-glass) instalado, o Vidro o usa como base e desliga o ajuste automático dele, que deixava as janelas opacas na bateria. O `desinstalar.sh` religa.
- Reaplicar o Aura Glass apaga o estilo das janelas; rode `./instalar.sh janelas` de novo.

## Agradecimentos

O Vidro existe porque muita gente publicou o próprio trabalho. Obrigado a:

- **[Aura Glass](https://github.com/DevWebeloper/aura-glass)** e **[GNOME-macOS-Tahoe](https://github.com/kayozxo/GNOME-macOS-Tahoe)**, a base sobre a qual ele nasceu;
- **[Kora](https://github.com/bikass/kora)**, pelos ícones;
- **[Dash to Dock](https://github.com/micheleg/dash-to-dock)**, **[Blur my Shell](https://github.com/aunetx/blur-my-shell)** e **[Status Tray](https://github.com/keithvassallomt/status-tray)**, com que os painéis trabalham;
- **[GNOME](https://www.gnome.org)**, **[MET Norway](https://api.met.no)** e **[OpenStreetMap](https://www.openstreetmap.org/copyright)**;
- **[Glassline](https://glasslineapp.com)** e **[Klassy](https://github.com/paulmcauley/klassy)**, pela inspiração.

A lista completa, com o que cada um trouxe e as licenças, está em **[CREDITOS.md](CREDITOS.md)**.

## Licença

[GPL-3.0-or-later](LICENSE). Os projetos citados mantêm as próprias licenças e não são distribuídos aqui.

## English

**Vidro** ("glass" in Portuguese) is a glass look for **GNOME 48**: transparent top bar and dock, custom panels (controls, Wi-Fi, sound, battery, weather, notifications, today), dock magnification with window previews, and translucent GTK 4 windows whose outline, buttons and folders follow the system accent colour. The interface is in Portuguese only for now.

Install with `./instalar.sh`, undo with `./desinstalar.sh`, then log out and back in. No `sudo` needed. User Themes, Dash to Dock, Blur my Shell and Status Tray are optional but recommended. Credits and thanks are in [CREDITOS.md](CREDITOS.md).
