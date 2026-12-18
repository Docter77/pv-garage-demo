# Star catalog attribution

The data in garage-star-catalog-v1.js is a modified subset of HYG v4.1,
by David Nash / Astronexus: https://github.com/astronexus/HYG-Database
Source: hyg/CURRENT/hygdata_v41.csv (J2000 epoch and equinox).
License: Creative Commons Attribution-ShareAlike 4.0 International.
https://creativecommons.org/licenses/by-sa/4.0/

Changes: retained HIP ID, common name, RA (hours), declination (degrees) and
visual magnitude for stars of magnitude <= 3 plus vertices used by the four
line figures. Excluded the Sun and entries without HIP IDs. This derived
catalog remains under CC BY-SA 4.0. No endorsement by the catalog author.

The line figures are simple manually specified connections: Big Dipper
(an asterism in Ursa Major), Cassiopeia, Orion, and Cygnus. These are not
official IAU boundaries. Other code and assets retain their existing licenses.
Astronomy Engine 2.1.19, already bundled with this card, is MIT licensed.


The companion garage-star-catalog-expanded-v1.js is a further modified
subset of the same HYG v4.1 source, extending the selection to magnitude 4
and including additional figure vertices. It is also under CC BY-SA 4.0.
Additional figures: Little Dipper, Great Square of Pegasus, Cepheus and Aquila.
