# Exotic Delights Order Desk

EXOTIC DELIGHTS – OWNER ORDER MANAGEMENT SYSTEM

Build a complete, professional, modern and mobile-friendly Order Management Web Application for my business, EXOTIC DELIGHTS.

Existing business website: https://www.exoticdelights.in/

1. MAIN PURPOSE

I am the owner of Exotic Delights.

Customers contact me through phone calls, WhatsApp or direct visits and tell me which products they need.

I want a private website where I can quickly record all customer orders, save them permanently and access them whenever I want.

IMPORTANT:

- This is NOT an ecommerce website.
- Customers should NOT place orders directly through this application.
- Only I, as the business owner, will enter customer orders.
- Keep the application simple, fast and easy to use.
- Avoid unnecessary features.
2. ADMIN LOGIN

Create a secure owner login system.

- Email and password login.
- Only authorised users can access the dashboard.
- Keep all customer and order information private.
- Add logout functionality.
3. DASHBOARD

Create a beautiful dashboard showing:

- Total Orders
- Today's Orders
- This Month's Orders
- Recent Orders

Use attractive dashboard cards and clear statistics.

4. ADD NEW CUSTOMER ORDER

Create a simple and fast order entry form.

CUSTOMER DETAILS:

- Customer Name (Required)
- Mobile Number (Required)
- Customer Address (Optional)

ORDER DETAILS:

- Order ID (Automatically generated)
- Order Date and Time (Automatically generated)
- Product Name
- Product Quantity
- Product Price (Optional)
- Additional Notes (Optional)

Allow me to add multiple products to a single customer's order.

Provide an Add Another Product button.

Allow me to remove products from the order before saving.

Customer address must remain optional. Never force me to enter an address.

5. PRODUCT MANAGEMENT

Use my existing website https://www.exoticdelights.in/ as a reference for the product catalogue.

I want to select products quickly when recording customer orders.

Features:

- Search products by name.
- Add products manually.
- Add product prices if available.
- Add product categories.
- Edit and delete products.
- Import products through CSV or Excel.
- Allow me to maintain my own product catalogue.

IMPORTANT: Do not invent product names, images or prices. If automatic product import from my existing website is unavailable, provide a simple CSV import option and manual product entry.

6. SAVED ORDERS

Create a separate page called ALL ORDERS.

Display all saved customer orders in a clean table.

Show:

- Order ID
- Customer Name
- Mobile Number
- Address (only if available)
- Products
- Order Date
- Order Notes

Allow me to:

- View complete order details.
- Edit existing orders.
- Delete orders with confirmation.
- Search by customer name.
- Search by mobile number.
- Search by Order ID.
- Filter orders by date.
- Sort orders by newest and oldest.
7. CUSTOMER HISTORY

When I search for a customer's mobile number, show their previous orders.

Allow me to see all previous purchases and customer details.

If the same customer places another order, make it easy to reuse their saved customer information.

8. EXPORT AND BACKUP

Provide the following options:

- Export all orders to Excel-compatible CSV.
- Export individual order details.
- Download customer order history.
- Backup all order data regularly.

Make sure I can retrieve my business data whenever needed.

9. BEAUTIFUL UI AND DESIGN

This is very important.

I want the website to look like a premium professional business management dashboard.

BRANDING:

- Business Name: EXOTIC DELIGHTS
- Use an elegant cream, dark brown and subtle gold colour palette.
- Create a premium and modern appearance.

DESIGN REQUIREMENTS:

- Beautiful dashboard layout.
- Modern typography.
- Elegant navigation sidebar.
- Attractive dashboard cards.
- Clean order entry forms.
- Professional tables.
- Rounded corners and subtle shadows.
- Beautiful icons.
- Smooth and subtle animations.
- Clear buttons and status indicators.
- Proper spacing and alignment.
- Easy-to-read text.
- Responsive mobile layout.

Make it look like a professionally designed business application, not a basic spreadsheet.

10. SIMPLE NAVIGATION

Create these main sections:

1. Dashboard
2. Add New Order
3. All Orders
4. Products
5. Customers
6. Reports
7. Settings

Keep navigation simple and intuitive.

11. DATABASE AND PERMANENT STORAGE

I need all my customer information and orders to be stored permanently.

Preferred free technology:

- Google Sheets for database storage.
- Google Apps Script for backend functionality.
- Free hosting and deployment wherever possible.

Alternative: If a more suitable free database is needed, use Supabase Free Tier.

IMPORTANT REQUIREMENTS:

- Do not store important order data only in browser local storage.
- Data must remain available after refreshing the page.
- Data must remain available after logging out and logging in again.
- I should be able to access the same data from my mobile and laptop.
- Secure all customer information.
- Use proper database access permissions.
- Never expose private database credentials in frontend code.
12. FREE USAGE REQUIREMENTS

My priority is to operate this application without monthly subscription fees.

- Use free-tier services wherever possible.
- Avoid paid APIs.
- Avoid paid integrations.
- Avoid unnecessary third-party services.
- Avoid paid hosting if a suitable free alternative exists.
- Do not activate paid subscriptions automatically.
- Explain any service that might require payment.
- Make data export and backup possible so I am not locked into one platform.

I understand that free hosting and database services have usage limits. Design the application to minimise costs and operate within free-tier limits for as long as possible.

13. FINAL INSTRUCTIONS

Build a COMPLETE WORKING APPLICATION.

Do not create just a static design or demo.

All buttons, forms, search functions, editing, deleting, saving and exporting must work.

First create the complete frontend, database structure and backend integration.

Test the complete order creation and retrieval process.

Prioritise these three things above everything else:

1. FAST CUSTOMER ORDER ENTRY.
2. BEAUTIFUL PROFESSIONAL UI.
3. RELIABLE PERMANENT ORDER STORAGE.

The final application should be simple enough for me to record a customer's complete order within a few seconds.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/996bede1-12b5-5e09-9ec8-da06f3cf2b09).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
