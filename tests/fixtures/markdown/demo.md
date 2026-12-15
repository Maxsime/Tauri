---
titre: Démonstration du rendu Markdown
auteur: Liseuse
date: 2026-12-14
mots-clés: [test, gfm, katex, mermaid]
---

# Démonstration du rendu

Fichier de test visuel de la phase P1. Chaque section couvre une ou plusieurs exigences de docs/SPEC.md, indiquées entre parenthèses.

## Texte et liens

Du **gras**, de l'*italique*, du ~~barré~~, du `code en ligne` et un autolien : https://v2.tauri.app (MD-01).

Un lien vers une [ancre interne](#tableaux), un autre vers un [second fichier](annexe.md) et une note de bas de page[^1] (MD-01, MD-08).

> Une citation ordinaire, pour comparer avec les alertes plus bas.

Listes imbriquées :

1. Premier niveau
   - Second niveau
     - Troisième niveau
2. Retour au premier niveau

Liste de tâches :

- [x] Tableaux
- [x] Maths
- [ ] Diagrammes

[^1]: Les notes de bas de page sont regroupées en fin de document.

## Tableaux

Nomenclature volontairement large, pour le défilement horizontal, l'en-tête collant, le tri et la copie en TSV (MD-02).

| Repère | Type | Valeur | Tolérance | Diélectrique | Tension max | Boîtier | Quantité | Fonction | Remarque |
|:-------|:-----|-------:|:---------:|:-------------|------------:|:--------|---------:|:---------|:---------|
| R1 | Résistance | 10 kΩ | 1 % | — | 50 V | 0603 | 4 | Rappel I²C | Série E96 |
| R2 | Résistance | 4,7 kΩ | 1 % | — | 50 V | 0603 | 2 | Pont diviseur ADC | Vérifier l'impédance d'entrée de l'ADC |
| C1 | Condensateur | 100 nF | 10 % | X7R | 16 V | 0402 | 12 | Découplage | Au plus près des broches VDD |
| C2 | Condensateur | 10 µF | 20 % | X5R | 10 V | 0805 | 2 | Réservoir | Tenir compte de la chute de capacité sous tension continue |
| L1 | Inductance | 4,7 µH | 20 % | — | — | 1210 | 1 | Convertisseur abaisseur | Courant de saturation ≥ 1,5 A |
| D1 | Diode Schottky | — | — | — | 40 V | SOD-123 | 1 | Protection contre l'inversion | Chute directe ≈ 0,4 V |

Alignements :

| Gauche | Centre | Droite |
|:-------|:------:|-------:|
| a | b | c |
| texte plus long | centré | 1 234,56 |

## Mathématiques

En ligne : la fréquence de coupure d'un filtre RC du premier ordre vaut $f_c = \frac{1}{2\pi RC}$ (MD-03).

En bloc :

$$
H(j\omega) = \frac{1}{1 + j\omega RC}, \qquad |H(j\omega)| = \frac{1}{\sqrt{1 + (\omega RC)^2}}
$$

$$
X(f) = \int_{-\infty}^{+\infty} x(t)\, e^{-j 2 \pi f t} \, \mathrm{d}t
$$

$$
\begin{bmatrix} V_1 \\ V_2 \end{bmatrix} =
\begin{bmatrix} Z_{11} & Z_{12} \\ Z_{21} & Z_{22} \end{bmatrix}
\begin{bmatrix} I_1 \\ I_2 \end{bmatrix}
$$

## Diagramme

Chargé à la demande (MD-04).

```mermaid
flowchart LR
    A[Fichier .md] --> B[markdown-it]
    B --> C[DOMPurify]
    C --> D[Rendu]
    B -. maths .-> E[KaTeX]
    B -. diagrammes .-> F[Mermaid]
```

## Code

Coloration et bouton copier (MD-05).

```vhdl
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity counter is
  generic (N : positive := 8);
  port (
    clk, rst : in  std_logic;
    q        : out unsigned(N - 1 downto 0)
  );
end entity;

architecture rtl of counter is
  signal cnt : unsigned(N - 1 downto 0) := (others => '0');
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if rst = '1' then
        cnt <= (others => '0');
      else
        cnt <= cnt + 1;
      end if;
    end if;
  end process;
  q <= cnt;
end architecture;
```

```verilog
module blink #(parameter N = 24) (
  input  wire clk,
  output wire led
);
  reg [N-1:0] cnt = 0;
  always @(posedge clk) cnt <= cnt + 1'b1;
  assign led = cnt[N-1];
endmodule
```

```c
#include <stdint.h>

/* Moyenne glissante sur 8 échantillons, sans division. */
uint16_t moving_average(uint16_t sample)
{
    static uint16_t buffer[8];
    static uint32_t sum;
    static uint8_t index;

    sum -= buffer[index];
    buffer[index] = sample;
    sum += sample;
    index = (uint8_t)((index + 1u) & 7u);
    return (uint16_t)(sum >> 3);
}
```

```python
import math


def cutoff(r: float, c: float) -> float:
    """Fréquence de coupure à -3 dB d'un filtre RC passe-bas."""
    return 1.0 / (2.0 * math.pi * r * c)
```

## Alertes

Rendu des alertes GitHub (MD-06).

> [!NOTE]
> Information utile, même en lecture rapide.

> [!TIP]
> Conseil facultatif.

> [!IMPORTANT]
> Information indispensable.

> [!WARNING]
> Point qui demande une attention immédiate.

> [!CAUTION]
> Conséquence négative possible d'une action.

## Images

Image relative, servie depuis le dossier du fichier (MD-07) :

![Image relative](img/test-image.png)

Image distante, bloquée tant que l'option n'est pas activée (MD-07, APP-09) :

![Badge distant](https://img.shields.io/badge/image-distante-blue)

## HTML brut

HTML autorisé après assainissement (MD-11) : <kbd>Ctrl</kbd>+<kbd>E</kbd>, H<sub>2</sub>O, 10<sup>3</sup>.

<details>
<summary>Bloc repliable en HTML</summary>

Contenu masqué, affiché au clic.

</details>
