import React, { useState } from 'react';
import { preventSpecialCharsForCode } from '../../utils/validation';
import { fetchDriverByPlate } from '../../lib/supabaseClient';

export const PlateSearchBox: React.FC = () => {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSearch = async () => {
    const cleaned = query.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    const driver = await fetchDriverByPlate(cleaned);
    if (driver) {
      setResult(driver);
    } else {
      setResult(null);
      setError(`No driver found for "${cleaned}"`);
    }
    setLoading(false);
  };

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    preventSpecialCharsForCode(e);
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSearch();
    }
  };

  return (
    <div className="mt-4 flex flex-col items-center w-full max-w-sm">
      <div className="flex w-full gap-2">
        <input
          type="text"
          placeholder="Enter city‑plate / MTOP"
          value={query}
          onChange={e => setQuery(e.target.value.toUpperCase())}
          onKeyDown={handleKey}
          className="flex-1 px-3 py-2 border rounded-md focus:outline-none"
        />
        <button
          onClick={handleSearch}
          disabled={loading}
          className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? '…' : 'Search'}
        </button>
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setResult(null);
              setError(null);
            }}
            className="text-gray-500 hover:text-gray-800"
          >
            ×
          </button>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

      {result && (
        <div className="mt-3 w-full p-4 border rounded-md bg-gray-50">
          <h4 className="font-medium">Driver details</h4>
          <p>Name: {result.driverName || result.driver_name}</p>
          <p>Plate: {result.cityPlateNumber || result.mtopNumber}</p>
          <p>Contact: {result.contact || result.driver_contact}</p>
          <p>Category: {result.vehicleCategory}</p>
        </div>
      )}
    </div>
  );
};