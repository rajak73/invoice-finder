// A made-up cleaning firm with two customers.
export const EXAMPLE = {
  today: '2026-12-24',
  mine: `Invoice,Customer,Date,Amount,Work order,Terms
2041,Northside Grocers,10/19/2026,1860.00,WO 88120,30
2044,Northside Grocers,11/02/2026,2415.50,WO 88341,30
2047,Northside Grocers,11/16/2026,980.00,WO 88502,30
2052,Northside Grocers,12/01/2026,3120.75,WO 88719,30
2055,Northside Grocers,12/07/2026,1240.00,WO 88790,30
2058,Northside Grocers,12/14/2026,760.00,WO 88811,30
2043,Bright Dental Group,10/28/2026,540.00,,45
2049,Bright Dental Group,11/23/2026,540.00,,45
2054,Bright Dental Group,12/04/2026,1325.00,,45`,
  portals: [
    ['Northside Grocers', `Invoice Number,Work Order,Submitted Date,Total,Status,Reason
INV-2041,88120,10/20/2026,1860.00,Paid,
INV-2044,88341,11/03/2026,2415.50,Rejected,Photos of finished work missing
INV-2074,88502,11/17/2026,980.00,Approved,
INV-2055,88790,12/08/2026,1204.00,Pending approval,
INV-2058,88811,12/15/2026,760.00,Approved,`],
    ['Bright Dental Group', `Invoice #,Date,Amount,Status
2043,10/29/2026,540.00,Approved
2049,11/24/2026,540.00,Submitted
2054,12/04/2026,1325.00,Approved`],
  ],
};
