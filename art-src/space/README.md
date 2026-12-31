# Space: where its pictures and numbers come from

`make.py` turns the raw downloads into `public/space` (its folder names are in the script).

| What | From | Terms |
| --- | --- | --- |
| Earth by day, India close up, Earth by night | NASA GIBS (`BlueMarble_ShadedRelief_Bathymetry`, `VIIRS_Black_Marble`) | public domain |
| Earth's relief, open water and clouds in one picture | three.js r186 examples, from Solar System Scope | CC BY 4.0 |
| Moon, Mercury, Venus, Mars, Jupiter, Saturn and its rings, Uranus, Neptune | [Solar System Scope](https://www.solarsystemscope.com/textures/) | CC BY 4.0 |
| Dione, Enceladus, Iapetus, Mimas, Rhea, Tethys (PIA18434 to PIA18439), Triton (PIA18668), Titan (PIA19658), Pluto (PIA11707), Charon (PIA19866) | NASA/JPL-Caltech/SSI/LPI, NASA/JHUAPL/SwRI, by images.nasa.gov | public domain |
| Heights of the Moon | LRO LOLA `ldem_4` (PDS) | public domain |
| Heights of Mars | MGS MOLA `megt90n000cb` (PDS) | public domain |
| The Milky Way | NASA SVS 4851, Deep Star Maps 2020 | public domain |
| Stars | [HYG v4.1](https://www.astronexus.com/hyg/) | CC BY-SA 4.0 |
| Planets of other stars | NASA Exoplanet Archive, `pscomppars` | public, cite the archive |
| Galaxies | 2MASS Redshift Survey (Huchra et al. 2012), by HEASARC | public, cite the survey |
| Orbits of moons and asteroids on 31 December 2026 | JPL Horizons | public |

What was never photographed (the south of Pluto, Charon and Triton) is filled in with noise of the same colours. Saturn's
moons are mapped in false colour, infrared to ultraviolet: most of that is taken out. Io, Europa, Ganymede and Callisto are
made in code (`src/space/ground.ts`).

The site must credit Solar System Scope and HYG: the space map's foot does.
