# Tuiles d'essai au schéma Mapbox Streets v8

`streets-v8/{z}/{x}/{y}.mvt` (zooms 10 à 15, environ 4,5 Mo) sert à l'aperçu des thèmes
Lagune et Ardoise (`cards/test/apercu-themes.mjs`) sans jeton Mapbox.

- **Données** : © les contributeurs d'OpenStreetMap, sous licence ODbL
  (<https://www.openstreetmap.org/copyright>).
- **Origine** : un extrait d'une construction Protomaps v4 (fichier `.pmtiles`),
  récrit au schéma Streets v8 par `streets-v8-depuis-protomaps.mjs` :
  `water`, `waterway`, `landuse`, `landcover` (tiré de `landuse`, jusqu'au zoom 12),
  `building`, `road`, `place_label`, `natural_label`.
- **Zone** : Annecy, le lac et la ville, en Haute-Savoie. Aux hauts zooms, environ
  6,08 à 6,20 E et 45,84 à 45,93 N ; les tuiles des zooms 10 et 11, plus grandes,
  couvrent environ 5,9 à 6,4 E et 45,77 à 46,12 N. Le lac exerce la bande des hauts-fonds, le Thiou les cours d'eau. Aucun point
  d'intérêt, aucune adresse.
- Les géométries sont celles de l'extrait (étendue 4096, marge de 64 unités, 128 pour
  l'eau), sauf les bâtiments, simplifiés sous le pixel et sans les plus petits.
- Ce ne sont pas les vraies tuiles Mapbox : les classes et les rangs (`symbolrank`)
  sont des correspondances approchées. Le rendu réel se vérifie avec un jeton, sur le
  téléphone ou l'autoradio.

Refaire le jeu de tuiles :

```
node cards/test/fixtures/streets-v8-depuis-protomaps.mjs <extrait.pmtiles>
```
