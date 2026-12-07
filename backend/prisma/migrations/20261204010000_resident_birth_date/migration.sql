-- Data de nascimento do morador (idade e menor de idade calculados na tela).
-- Fica opcional no banco porque os moradores antigos ainda não têm a data;
-- o cadastro novo exige a data pela API.
ALTER TABLE "Resident" ADD COLUMN "birthDate" DATE;
