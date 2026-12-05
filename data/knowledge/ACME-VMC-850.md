doc_id: ACME-VMC-850
title: Acme VMC-850 CNC Maintenance Manual (Synthetic)
machine_id: VMC-2,VMC-3
synthetic: true

[[PAGE 1]]
Acme VMC-850 Vertical Machining Center — General Overview & Electrical Specs
Synthetic OEM-style training manual for VMC-2 (Bay A-2) and VMC-3 (Bay A-3).
Main Power: 415V 3-phase 50Hz. Spindle motor: 11 kW AC induction with forced 24V DC top cooling fan (SP-FAN-24V).
VFD Drive Cabinet houses the Spindle Drive and Thermal Overload Relay (SP-OLR-18A).
Never operate the spindle above 10,000 RPM unless P4 precision bearings (SP-BRG-7014) are fitted.

[[PAGE 4]]
Safety Lock-Out / Tag-Out (LOTO) Standard Procedure — Acme VMC-850
Mandatory before opening spindle shroud, rear electrical cabinet, or touching drive terminals:
1. Press the red Emergency Stop (E-Stop) mushroom button on the operator pendant.
2. Rotate the main power isolator switch (ISO-VMC2 or ISO-VMC3) on the rear cabinet to OFF.
3. Attach your personal padlock and red Danger Tag to the isolator hasp.
4. Wait 3 minutes for DC bus capacitors to discharge and confirm the VFD charge LED is dark before opening any guard.

[[PAGE 12]]
Alarms: 2001, 2002
Alarm 2001 — Spindle Overload / Thermal Trip Diagnosis
Trigger condition: Spindle drive current exceeds 115% for more than 8 seconds or spindle housing temperature exceeds 75°C.
Common causes in order of likelihood:
1. Top spindle cooling fan motor (SP-FAN-24V) stalled, loose 24V connector, or clogged intake mesh.
2. VFD thermal overload relay (SP-OLR-18A) tripped due to blocked cabinet airflow.
3. Mechanical spindle drag from dry or damaged angular contact bearing (SP-BRG-7014).
Alarm 2002 — Spindle Orientation Sensor Timeout (check proximity sensor gap 1.2 mm).

[[PAGE 13]]
Alarms: 2001
Alarm 2001 — Step-by-Step Repair Procedure
Prerequisite: Confirm full LOTO is completed before touching guards or shroud.
Step 1: Remove the top spindle fan cover (4x M5 hex bolts) and check whether the 24V DC cooling fan (SP-FAN-24V) spins freely by hand and receives 24V DC on pins 1-2. If seized or dead, replace with SP-FAN-24V (Bin B-14).
Step 2: Clean oil-mist dust from the radiator fins and air intake filter using dry compressed air below 2 bar.
Step 3: Open rear VFD cabinet, inspect Thermal Overload Relay (SP-OLR-18A). Wait 10 minutes for bimetallic strip cool-down, then press the blue RESET button firmly.
Step 4: Rotate the spindle nose by hand; if grinding or axial play is felt, inspect Spindle Bearing (SP-BRG-7014) and escalate if replacement is required.

[[PAGE 14]]
Alarms: 2003, 2004
Spindle Bearing Inspection & Replacement Policy (SP-BRG-7014)
Standard specification requires Angular Contact Bearing 7014C P4 precision grade (SP-BRG-7014, Bin A-03).
If SP-BRG-7014 stock is zero, P5 grade alternative SP-BRG-7014-P5 (Bin A-04) may be used ONLY as a temporary emergency fitment up to 6,000 RPM and requires explicit supervisor approval before installation.
Alarm 2003 — Spindle Lub-Oil Pressure Low: verify oil mist reservoir level and 0.4 MPa air supply.
