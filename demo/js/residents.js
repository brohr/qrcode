// CONNECTION POINT FOR REAL RESIDENT RECORDS
//
// The review page knows about resident records only through ResidentRecords.find().
// To connect a real database, replace the body of find() and keep the same answer:
//
//   find({ owic, passport }) -> Promise of an array of records that match EITHER number,
//   each { owic, passport, name, father, photo }.  No match: an empty array.
//   If the database can't be reached, reject. The page then asks staff to look the
//   person up by hand.
//
// Everyone below is invented. `photo` is the number of a drawing in common.js.
var MOCK_RESIDENTS = [
  { owic: 'DEMO/000101', passport: 'XX000101', name: 'SAMPLE AUNG AUNG', father: 'SAMPLE BA MAUNG', photo: 0 },
  { owic: 'DEMO/000102', passport: 'XX000102', name: 'SAMPLE THIDA', father: 'SAMPLE KO GYI', photo: 1 },
  { owic: 'DEMO/000103', passport: 'XX000103', name: 'SAMPLE AUNG AUNG', father: 'SAMPLE TUN TUN', photo: 2 },
  { owic: 'DEMO/000104', passport: 'XX000104', name: 'SAMPLE SU SU', father: 'SAMPLE HLA HLA', photo: 3 },
  { owic: 'DEMO/000105', passport: 'XX000105', name: 'SAMPLE KYAW KYAW', father: 'SAMPLE MYA MAUNG', photo: 4 }
];
var ResidentRecords = {
  find: function (query) {
    return Promise.resolve(MOCK_RESIDENTS.filter(function (r) {
      return r.owic === query.owic || r.passport === query.passport;
    }));
  }
};
