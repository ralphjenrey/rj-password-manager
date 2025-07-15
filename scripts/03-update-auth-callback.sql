-- Update RLS policies to handle OAuth users
-- This ensures Google OAuth users are properly handled

-- Update the groups policy to handle OAuth users
DROP POLICY IF EXISTS "Users can only see their own groups" ON groups;
CREATE POLICY "Users can only see their own groups" ON groups
  FOR ALL USING (auth.uid() = user_id);

-- Update the passwords policy to handle OAuth users  
DROP POLICY IF EXISTS "Users can only see their own passwords" ON passwords;
CREATE POLICY "Users can only see their own passwords" ON passwords
  FOR ALL USING (auth.uid() = user_id);

-- Update the user_pins policy to handle OAuth users
DROP POLICY IF EXISTS "Users can only see their own pins" ON user_pins;
CREATE POLICY "Users can only see their own pins" ON user_pins
  FOR ALL USING (auth.uid() = user_id);

-- Add a function to handle new user creation from OAuth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  -- This function can be used to set up default data for new OAuth users
  -- Currently just returns the new record, but can be extended
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for new user signup (optional)
-- DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
-- CREATE TRIGGER on_auth_user_created
--   AFTER INSERT ON auth.users
--   FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();
