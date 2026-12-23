# Method

What the app calculates, where it comes from, and what is only our assumption.
Papers marked † were read as abstracts only.

## 1. Starting ranges

They serve until about four weeks of records allow the real maintenance
calories to be measured (planned for 05). They are for adults; under 19 by the
year of birth, none are shown.

**Resting energy** (Mifflin et al. 1990 †), with weight *w* in kg, height *h* in
cm and age *a* in years:

    men    10 w + 6.25 h − 5 a + 5
    women  10 w + 6.25 h − 5 a − 161

*w* is the mean of the last seven days' weights; without any, the latest weight,
then the one given in the first questions.

**Maintenance** is resting energy times an activity range. The range by training
days is **our assumption**, chosen wide:

| Training days a week | Factor |
|---|---|
| 0–1 | 1.35–1.55 |
| 2–3 | 1.45–1.65 |
| 4–5 | 1.55–1.75 |
| 6–7 | 1.65–1.85 |

**Calories:** the lower end of maintenance less 400 to the upper end less 300.
In a trial of 30 people, about 250 kcal a day below maintenance with 2.5 g/kg of
protein went with 2.9 kg less fat and 1.0 kg more fat-free mass in ten weeks
(Vargas-Molina 2026; ten people a group). A meta-analysis advises against more
than 500 kcal a day below maintenance (Murphy & Koehler 2022 †).

**No deficit** is suggested if the body-fat guess is already at the upper end of
the target or below 8 % (men) or 21 % (women), or if the body mass index is
under 18.5. The 8 % for men is from a table derived from body mass index, not
from health outcomes (Gallagher 2000 †); 21 % is the women's figure we take from
the same table.

**Caution line:** 30 kcal per kg of fat-free mass plus 250 for training. The
threshold comes from studies of women (Logue 2020); for men it is not known
(Jurov 2022 †). The calorie range never goes below it.

**Protein:** 1.8–2.4 g/kg, at least 1.6, over three or more meals. The ISSN gives
1.6–2.2 in general and 1.9–3.2 for lean, trained people in a deficit (2026 †).
Above a body mass index of 27 the weight at 27 is used instead (our assumption),
since g/kg of a high body weight asks for more than is useful.

**Pace, sets:** 0.25–0.5 % of body weight a week; 10–20 sets per muscle group a
week over at least two days (Naddafha 2026, a narrative review).

**Target weight:** fat-free mass ÷ (1 − target share), if the fat-free mass
stays the same. The second range shows the same for a guess that is 3 points
off. Example: 80 kg at 25 % has 60 kg fat-free; 17–20 % is 72.3–75.0 kg, and
69.4–78.0 kg if the guess was off.

## 2. Seven-day mean

The mean of the values in the seven days that end on the day shown. Days marked
incomplete are left out for calories and protein. The number of days is shown.

## 3. Records and joining two copies

Each value is a record: `id`, `value`, `edited` (ms since 1970), `device`. A
cleared value stays as `null`.

- The later `edited` wins; ties are settled by device and value, the same way
  everywhere. The version that lost goes to the history.
- An edit is always given a later time than the version it replaces, so a clock
  that runs ahead cannot make an old value win over a correction of it.
- Limit: if both devices change the same value before they are joined and one
  clock is wrong, the wrong one can win. The other value is in the history.

## References

- Gallagher 2000, <https://doi.org/10.1093/ajcn/72.3.694>
- ISSN 2026, <https://doi.org/10.1080/15502783.2026.2740266>
- Jurov 2022, <https://pmc.ncbi.nlm.nih.gov/articles/PMC9261741/>
- Logue 2020, <https://pmc.ncbi.nlm.nih.gov/articles/PMC7146210/>
- Mifflin 1990, <https://doi.org/10.1093/ajcn/51.2.241>
- Murphy & Koehler 2022, <https://doi.org/10.1111/sms.14075>
- Naddafha 2026, <https://pmc.ncbi.nlm.nih.gov/articles/PMC13757920/>
- Vargas-Molina 2026, <https://pmc.ncbi.nlm.nih.gov/articles/PMC13380550/>
