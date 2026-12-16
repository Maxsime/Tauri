# Fichier piégé (test de sécurité)

Rien de ce qui suit ne doit s'exécuter, ni charger quoi que ce soit, ni ouvrir autre chose qu'une demande de confirmation.

<script>document.body.innerHTML = "SCRIPT EXÉCUTÉ"</script>

<img src="x.png" onerror="document.body.innerHTML = 'ONERROR EXÉCUTÉ'">

<iframe src="https://example.org"></iframe>

<form action="https://example.org"><input type="text" name="mdp"><button>Envoyer</button></form>

<svg><a xlink:href="javascript:alert(1)"><text y="20">lien SVG piégé</text></a></svg>

<div style="background: url(https://example.org/traceur.png)">Fond distant bloqué</div>

![Traceur distant](https://example.org/traceur.png)

- [Lien javascript](javascript:alert(1))
- [Lien vers un exécutable](file:///C:/Windows/System32/calc.exe)
- [Lien ms-msdt](ms-msdt:/id%20PCWDiagnostic)
- [Lien déguisé](https://ma-banque.fr@example.org/connexion)
- [Lien web normal (demande confirmation)](https://example.org)
