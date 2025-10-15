# Housing Performance Hub (HTML)

A beautiful, interactive dashboard that reads your Excel file directly in the browser and renders finance + operations insights. No backend needed.

## How to use

1. Open `index.html` in a browser (Chrome/Edge). For best results use a local server (e.g., VS Code Live Server).
2. Click "Upload latest Excel" and select `Apr-Sep Housing.xlsx` (or drop anywhere).
3. The dashboard auto-updates. Use filters for Month/Client/Location and the search box for the table.

## Expected Excel schema

Headers may contain spaces; the app normalizes them. The following are recognized:

- Month
- Client Name (or Client)
- Location
- Rooms # (or Rooms)
- Total Bed Capacity #
- Security Deposit
- Total Rental Cost
- Total Landing Cost
- Bed Occupancy #
- Bed Un-occupancy #
- Associate Recovery
- Margin

Values like `₹ 1,23,456` are parsed automatically. Empty values are treated as 0.

## KPIs and charts

- Total Revenue, Cost, Margin
- Occupancy % + occupied/capacity
- ARPU (per occupied bed)
- MoM deltas on revenue, cost, margin, ARPU
- Revenue vs Cost vs Margin trend
- Occupancy gauge + trend
- Top clients by margin
- Revenue share by client (pie)
- Location performance (margin)
- Detailed, sortable table with conditional formatting
- Narrative insights

## Notes

- All computations run locally in your browser; no data leaves your machine.
- To change theme colors, edit `assets/styles.css` (variables at the top). The accent uses the brand's orange.
- The app attempts to load `Apr-Sep Housing.xlsx` by default from the same folder.
