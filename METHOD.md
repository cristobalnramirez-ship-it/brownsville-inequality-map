# Method

Built October 3, 2026, with the same pipeline as the [Houston Inequality Map](https://github.com/cristobalnramirez/houston-inequality-map). Shared measures use the same definitions, and where possible the same color scales, so the two maps can be compared directly. Raw downloads go in `data/raw/`, which is not committed; `scripts/download_sources.sh` lists them.

## Census (by tract and ZIP)

**Source.** U.S. Census Bureau, ACS 2020–2024 5-year estimates, via the Census Reporter API. The download covers 122 Cameron County tracts and 17 ZIP Code Tabulation Areas. Four of those ZIP areas (78535, 78567, 78569, 78592) extend past the county line, and their census figures describe the whole ZIP area.

**Tables used:**

| Table | Measure |
|---|---|
| B01003 | population |
| B19013 | median household income |
| B17001 | poverty |
| B03002 | race and ethnicity (Hispanic or Latino of any race; other groups non-Hispanic) |
| B25003 | tenure |
| B25070 | rent burden (30%+ of income) |
| B25064, B25077 | median rent and median home value (ZIP areas only) |

Estimates are withheld for tracts with fewer than 50 residents, and medians are withheld where the margin of error exceeds the estimate itself. Build: `scripts/build_census.py`.

## Single-family ownership (by tract and ZIP)

**Source.** Cameron Appraisal District GIS parcel export, `parcels_public.zip`. The parcels are dated 2026-09-14 and the export 2026-09-15; the record year is the 2027 roll in progress, with 2026 certified.

**Universe.** Property class `A` (single-family residential) with a living area: 108,915 homes. Cameron's class A does not separate mobile homes on owned land from other houses (Harris County's A1 does), so the county-to-county comparison is approximate.

**Location.** Two-thirds of homes have no site ZIP in the export. Every home is therefore placed by the centre of its parcel and assigned to the census tract or ZIP area containing it. All 108,915 homes fall in a tract; 4 fall outside every ZIP area.

**Owner types.** The same transparent keyword rules as Houston (`scripts/capital/owner_classes.py`):

| Type | Homes |
|---|---|
| individual | 100,217 |
| company | 4,301 |
| trust | 4,047 |
| public | 321 |
| lender | 29 |

- **No large operators.** No homes matched any of the large national single-family-rental operators, by name or by office address.
- **Housing authority.** The Brownsville Housing Opportunity Corporation (the Housing Authority of the City of Brownsville's affiliate; its tax bills go to the authority at 2606 Boca Chica Blvd) is counted as public, not company.
- **SpaceX.** Space Exploration Technologies Corp. is the largest company owner of single-family homes in the county: 145 homes. All are in tract 127, at Starbase (Laguna Madre Beach and Rio Grande Beach subdivisions) and in the Rio West Townhouse and Paradise Isle subdivisions. These homes are counted as company-owned, which is what they are; they are employer-owned housing rather than investor rentals.

**New construction.** Company-held homes built in the last two years (2024 or later) are left out of the company share, as in Houston. There are 831 of them, mostly unsold new construction.

**Measures:**

| Measure | Definition |
|---|---|
| `company_owned_pct` | company-owned homes ÷ all homes |
| `no_homestead_pct` | homes with no homestead exemption (`HS` in the exemption codes), so not claimed as the owner's primary residence. This covers rentals, second homes, and owners who never filed. It is not in the Houston map, because the HCAD file used there has no exemption codes. |
| `out_of_state_owner_pct` | homes whose owner's tax-bill state is not Texas |
| `absentee_pct` | homes whose owner's mailing address is not the property (house number and street name compared; directionals and street types ignored) |
| `recent_company_pct` | of existing homes whose latest deed is dated within the last three years, the share now owned by a company. The deed date `1900-01-01` means unknown and is ignored. |

Shares are withheld under 50 homes, or under 20 recent deeds for `recent_company_pct`.

**Countywide, weighted by homes:**

| Measure | Cameron | Harris |
|---|---|---|
| Company-owned | 3.2% | about 5% |
| No homestead exemption | 39.3% | not available |
| Out-of-state owners | 2.6% | not given |
| Recent buyers that are companies | 6.2% | not given |

**What drives the extremes.** Site cities recorded in the parcel data identify the places:

- **Coast.** Tract 123.05 (South Padre Island and Port Isabel) tops the county on company ownership (18.5%), homes with no homestead (79%), out-of-state owners (12.5%) and absentee owners (92%). These are second and vacation homes.
- **Brownsville.** Tracts 140.01, 140.02 and 135 stand out for company ownership and company buying.

## Prices and rents (by ZIP)

**Source.** Zillow Home Value Index (mid-tier, smoothed, seasonally adjusted) and Observed Rent Index, through August 2026. ZHVI covers 14 of the 17 ZIPs. ZORI covers 7, and its Brownsville series begins in 2024, so only one-year rent change is shown. Build: `scripts/build_capital_flow.py`. It also merges ownership by ZIP.

Over ten years, typical home values rose 79.5% in 78520, 85.6% in 78521 and 74.3% in 78526, against 45% in Harlingen (78550). Values are still rising slightly in Brownsville, while Harlingen's fell over the past year. These figures are descriptive; the map does not attribute causes.

## Mortgage lending (by tract)

**Source.** CFPB/FFIEC HMDA Data Browser, Cameron County (48061), home-purchase loans, actions 1–3, 2023–2025: 10,973 records. Each year is fetched separately because the API returns only the first year of a multi-year request.

**Measures.** Same as Houston (`scripts/capital/build_hmda_tracts.py`), restricted to site-built 1–4 unit homes: `investor_share`, `denial_rate` and `hispanic_share`. The Black-borrower share is computed but not shown; it is 1.1% countywide.

**Countywide:**

| Measure | Cameron | Harris |
|---|---|---|
| Purchase loans originated | 8,024 | — |
| Investor share | 9.8% | 9.2% |
| Owner-occupant denial rate | 11.2% | 12.4% |
| Hispanic or Latino share of owner-occupant borrowers | 76.1% | — |

Shares are withheld for 28 of 122 tracts with fewer than 20 loans.

## Toxic releases (by facility)

**Source.** U.S. EPA Toxics Release Inventory Basic Data File, Texas, reporting year 2024, the newest year EPA had published as of November 2026. Build: `scripts/build_tri.py`, the same script as the Houston map.

**Facilities.** 18 Cameron County facilities filed reports. Eight of them reported air releases. The largest:

| Facility | Air releases, 2024 | Main chemical |
|---|---|---|
| Saint-Gobain Abrasives, Brownsville | 29,546 lb | phenol |
| Seatrium AMFELS, Brownsville | 19,504 lb | xylene |
| Chem Pruf Door, Brownsville | 11,145 lb | styrene |
| Titan Fuel Terminals, Harlingen | 10,583 lb | toluene, xylene |

**Countywide:** about 75,800 lb into the air, 16,200 lb of it carcinogens. Harris County's total is 10.9 million lb.

**Display.** Circles are sized by on-site air releases on the same scale as the Houston map, so the difference in size between the two counties is real.

**Coverage.** TRI covers facilities in listed industries above employee and chemical-use thresholds. Activities outside those industries do not appear, whatever their emissions. Releases are not exposure or health risk.

## Limits

- **Cash buyers.** HMDA misses cash purchases, so investor buying is undercounted.
- **Company ownership.** "Company" approximates investor ownership: some families hold homes in LLCs, and some investors hold homes in their own names.
- **Homestead.** A missing homestead exemption does not prove a home is rented.
- **Colonias.** Mobile homes appraised as personal property (Texas class M) are not in class A, so some colonia housing is likely missing from the ownership counts.
