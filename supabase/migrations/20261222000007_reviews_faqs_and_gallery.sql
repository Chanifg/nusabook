-- =============================================================================
-- Reviews & FAQs Migration (Dynamic Storefront Content, Zero Frontend Hardcode)
-- =============================================================================

CREATE TABLE IF NOT EXISTS trip_reviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    package_id UUID NOT NULL REFERENCES tour_packages(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    reviewer_name VARCHAR(150) NOT NULL,
    reviewer_city VARCHAR(100),
    rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    travel_date DATE,
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_reviews_package ON trip_reviews(package_id);

CREATE TABLE IF NOT EXISTS trip_faqs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    package_id UUID REFERENCES tour_packages(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_faqs_package_order ON trip_faqs(package_id, sort_order);

ALTER TABLE trip_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_faqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view verified trip reviews" ON trip_reviews;
CREATE POLICY "Public can view verified trip reviews"
  ON trip_reviews FOR SELECT
  USING (is_verified = TRUE);

DROP POLICY IF EXISTS "Customers can post reviews for own bookings" ON trip_reviews;
CREATE POLICY "Customers can post reviews for own bookings"
  ON trip_reviews FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS "Public can view active trip FAQs" ON trip_faqs;
CREATE POLICY "Public can view active trip FAQs"
  ON trip_faqs FOR SELECT
  USING (is_active = TRUE);
